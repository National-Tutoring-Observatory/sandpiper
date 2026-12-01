import { useMutation } from "@tanstack/react-query";
import {
  data,
  redirect,
  useLoaderData,
  useNavigate,
  useRevalidator,
} from "react-router";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import requestApi, {
  type ApiRequestError,
} from "~/modules/cache/helpers/requestApi";
import { UserService } from "~/modules/users/user";
import sessionStorage from "../../../../sessionStorage";
import type { CompleteOnboardingInput } from "../authentication.types";
import Onboarding from "../components/onboarding";
import TermsAcceptance from "../components/termsAcceptance";
import sanitizeReturnTo from "../helpers/sanitizeReturnTo";
import type { Route } from "./+types/onboarding.route";

type OnboardingResponse = { data: { redirectTo: string | null } };

const VALID_ROLES = [
  "Researcher",
  "Grad Student",
  "Instructor/Faculty",
  "Other",
] as const;

const VALID_USE_CASES = [
  "Analyzing student-tutor interactions",
  "Training or evaluating AI tutors",
  "Educational research",
  "Curriculum development",
  "Other",
] as const;

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireAuth({ request });
  if (user.onboardingComplete && user.termsAcceptedAt) return redirect("/");
  return { termsAccepted: Boolean(user.termsAcceptedAt) };
}

export async function action({ request }: Route.ActionArgs) {
  const user = await requireAuth({ request });
  if (user.onboardingComplete && user.termsAcceptedAt) return redirect("/");

  const { intent, payload = {} } = await request.json();

  if (intent === "ACCEPT_TERMS") {
    await UserService.updateById(user._id, {
      termsAcceptedAt: new Date(),
    });
    return data({ success: true, intent: "ACCEPT_TERMS" });
  }

  if (intent === "COMPLETE_ONBOARDING") {
    if (!user.termsAcceptedAt) {
      return data(
        { errors: { general: "You must accept the terms first" } },
        { status: 400 },
      );
    }

    const { institution, userRole, useCases, scholarshipInterest } = payload;

    if (!institution || !String(institution).trim()) {
      return data(
        { errors: { institution: "Institution is required" } },
        { status: 400 },
      );
    }

    if (!VALID_ROLES.includes(userRole)) {
      return data(
        { errors: { userRole: "Please select a valid role" } },
        { status: 400 },
      );
    }

    if (
      !Array.isArray(useCases) ||
      useCases.length === 0 ||
      !useCases.every((v: string) =>
        (VALID_USE_CASES as readonly string[]).includes(v),
      )
    ) {
      return data(
        { errors: { useCases: "Please select at least one use case" } },
        { status: 400 },
      );
    }

    await UserService.updateById(user._id, {
      institution: String(institution).trim(),
      userRole,
      useCases,
      scholarshipInterest: Boolean(scholarshipInterest),
      onboardingComplete: true,
    });

    const session = await sessionStorage.getSession(
      request.headers.get("cookie"),
    );
    const redirectTo = sanitizeReturnTo(session.get("returnTo"));

    return data(
      { success: true, data: { redirectTo } },
      {
        headers: { "Set-Cookie": await sessionStorage.commitSession(session) },
      },
    );
  }

  return data({ errors: { general: "Invalid intent" } }, { status: 400 });
}

export function HydrateFallback() {
  return <div>Loading...</div>;
}

export default function OnboardingRoute() {
  const { termsAccepted } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const revalidator = useRevalidator();

  const acceptTermsMutation = useMutation({
    mutationFn: () =>
      requestApi<OnboardingResponse>({
        api: "/api/onboarding/terms",
        method: "POST",
      }),
    onSuccess: ({ data }) =>
      data.redirectTo ? navigate(data.redirectTo) : revalidator.revalidate(),
  });

  const completeOnboardingMutation = useMutation<
    OnboardingResponse,
    ApiRequestError,
    CompleteOnboardingInput
  >({
    mutationFn: (formData) =>
      requestApi<OnboardingResponse>({
        api: "/api/onboarding",
        method: "POST",
        data: formData,
      }),
    onSuccess: ({ data }) => navigate(data.redirectTo ?? "/"),
  });

  const isSubmitting =
    acceptTermsMutation.isPending || completeOnboardingMutation.isPending;

  const handleAcceptTerms = () => {
    acceptTermsMutation.mutate();
  };

  const handleSubmit = (formData: CompleteOnboardingInput) => {
    completeOnboardingMutation.mutate(formData);
  };

  const { error } = completeOnboardingMutation;
  const errors = error
    ? { [error.code ?? "general"]: error.message }
    : undefined;

  if (!termsAccepted) {
    return (
      <TermsAcceptance
        isSubmitting={isSubmitting}
        onAccept={handleAcceptTerms}
      />
    );
  }

  return (
    <Onboarding
      errors={errors}
      isSubmitting={isSubmitting}
      onSubmit={handleSubmit}
    />
  );
}
