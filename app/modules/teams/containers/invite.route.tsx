import { useMutation } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import type { StartLoginInput } from "~/modules/authentication/authentication.types";
import Signup from "~/modules/authentication/components/signup";
import getInitialCreditsAmount from "~/modules/billing/helpers/getInitialCreditsAmount.server";
import requestApi from "~/modules/cache/helpers/requestApi";
import type { Route } from "./+types/invite.route";

export async function loader() {
  return { initialCredits: getInitialCreditsAmount() };
}

export default function InviteRoute({
  params,
  loaderData,
}: Route.ComponentProps) {
  const loginMutation = useMutation({
    mutationFn: (data: StartLoginInput) =>
      requestApi<{ data: { redirectTo: string } }>({
        api: "/api/authentication",
        method: "POST",
        data,
      }),
    onSuccess: ({ data }) => {
      window.location.href = data.redirectTo;
    },
  });
  const [searchParams] = useSearchParams();

  const onSignupWithGithubClicked = () => {
    loginMutation.mutate({ provider: "github", inviteId: params.id });
  };

  const errorType = loginMutation.error?.message ?? searchParams.get("error");

  return (
    <Signup
      onSignupWithGithubClicked={onSignupWithGithubClicked}
      initialCredits={loaderData.initialCredits}
      errorType={errorType}
      title="National Tutoring Observatory"
      description="You've been invited to the National Tutoring Observatory annotation tool."
      showCredits={false}
    />
  );
}
