import { useMutation } from "@tanstack/react-query";
import { redirect, useSearchParams } from "react-router";
import getSessionUser from "~/modules/authentication/helpers/getSessionUser";
import getInitialCreditsAmount from "~/modules/billing/helpers/getInitialCreditsAmount.server";
import requestApi from "~/modules/cache/helpers/requestApi";
import type { StartLoginInput } from "../authentication.types";
import Signup from "../components/signup";
import type { Route } from "./+types/signup.route";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await getSessionUser({ request });
  if (user) return redirect("/");
  return { initialCredits: getInitialCreditsAmount() };
}

export function HydrateFallback() {
  return <div>Loading...</div>;
}

export default function SignupRoute({ loaderData }: Route.ComponentProps) {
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
  const errorType = loginMutation.error?.message ?? searchParams.get("error");

  const onSignupWithGithubClicked = () => {
    loginMutation.mutate({ provider: "github" });
  };

  return (
    <Signup
      onSignupWithGithubClicked={onSignupWithGithubClicked}
      initialCredits={loaderData.initialCredits}
      errorType={errorType}
    />
  );
}
