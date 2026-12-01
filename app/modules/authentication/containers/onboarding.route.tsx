import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  redirect,
  useLoaderData,
  useNavigate,
  useRevalidator,
} from "react-router";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import requestApi, {
  type ApiRequestError,
} from "~/modules/cache/helpers/requestApi";
import type { CompleteOnboardingInput } from "../authentication.types";
import Onboarding from "../components/onboarding";
import TermsAcceptance from "../components/termsAcceptance";
import type { Route } from "./+types/onboarding.route";

type OnboardingResponse = { data: { redirectTo: string | null } };

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireAuth({ request });
  if (user.onboardingComplete && user.termsAcceptedAt) return redirect("/");
  return { termsAccepted: Boolean(user.termsAcceptedAt) };
}

export function HydrateFallback() {
  return <div>Loading...</div>;
}

export default function OnboardingRoute() {
  const { termsAccepted } = useLoaderData<typeof loader>();
  const navigate = useNavigate();
  const revalidator = useRevalidator();
  const queryClient = useQueryClient();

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
    onSuccess: async ({ data }) => {
      await queryClient.invalidateQueries({
        queryKey: ["/api/authentication"],
      });
      navigate(data.redirectTo ?? "/");
    },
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
