import { useMutation } from "@tanstack/react-query";
import find from "lodash/find";
import { redirect, useNavigate, useSearchParams } from "react-router";
import { toast } from "sonner";
import type { StartLoginInput } from "~/modules/authentication/authentication.types";
import Signup from "~/modules/authentication/components/signup";
import getSessionUser from "~/modules/authentication/helpers/getSessionUser";
import getInitialCreditsAmount from "~/modules/billing/helpers/getInitialCreditsAmount.server";
import type { ApiRequestError } from "~/modules/cache/helpers/requestApi";
import requestApi from "~/modules/cache/helpers/requestApi";
import JoinTeam from "../components/joinTeam";
import getTeamInviteStatus from "../helpers/getTeamInviteStatus";
import { TeamService } from "../team";
import { TeamInviteService } from "../teamInvites";
import type { Route } from "./+types/join.route";

const STATUS_TO_ERROR: Record<string, string> = {
  expired: "EXPIRED_INVITE",
  full: "INVITE_FULL",
  revoked: "INVITE_REVOKED",
};

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await getSessionUser({ request });
  const initialCredits = getInitialCreditsAmount();
  const invite = await TeamInviteService.findOne({ slug: params.slug });

  if (!invite) {
    if (!user) throw redirect("/signup?error=EXPIRED_INVITE");
    return {
      isAuthenticated: true,
      slug: params.slug,
      status: "not_found",
      teamName: null,
      initialCredits,
    };
  }

  const inviteStatus = getTeamInviteStatus(invite);

  if (!user) {
    if (inviteStatus !== "active") {
      const errorCode = STATUS_TO_ERROR[inviteStatus] ?? "EXPIRED_INVITE";
      throw redirect(`/signup?error=${errorCode}`);
    }
    // The team name stays behind the login wall — an unauthenticated visitor
    // holding only a slug learns nothing about the team.
    return {
      isAuthenticated: false,
      slug: invite.slug,
      status: "active",
      teamName: null,
      initialCredits,
    };
  }

  const isMember = !!find(user.teams, (t) => t.team === invite.team);
  const team = await TeamService.findById(invite.team);

  return {
    isAuthenticated: true,
    slug: invite.slug,
    status: isMember ? "already_member" : inviteStatus,
    teamName: team?.name ?? null,
    initialCredits,
  };
}

export default function JoinRoute({
  params,
  loaderData,
}: Route.ComponentProps) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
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

  // A full page load lets the root loader show the joined message the server stored in the session.
  const joinTeamMutation = useMutation<
    { data: { redirectTo: string } },
    ApiRequestError
  >({
    mutationFn: () =>
      requestApi({ api: `/api/join/${params.slug}`, method: "POST" }),
    onSuccess: ({ data }) => {
      window.location.href = data.redirectTo;
    },
    onError: (error) => {
      if (error.status === 401) {
        navigate("/signup");
        return;
      }
      if (!error.code) toast.error(error.message || "An error occurred");
    },
  });

  const submitJoinTeam = () => {
    joinTeamMutation.mutate();
  };

  const onSignupWithGithubClicked = () => {
    loginMutation.mutate({
      provider: "github",
      returnTo: `/join/${params.slug}`,
    });
  };

  if (loaderData.isAuthenticated) {
    return (
      <JoinTeam
        teamName={loaderData.teamName}
        status={joinTeamMutation.error?.code ?? loaderData.status}
        isSubmitting={joinTeamMutation.isPending || joinTeamMutation.isSuccess}
        onJoinTeamClicked={submitJoinTeam}
        onGoHomeClicked={() => navigate("/")}
      />
    );
  }

  return (
    <Signup
      onSignupWithGithubClicked={onSignupWithGithubClicked}
      initialCredits={loaderData.initialCredits}
      errorType={loginMutation.error?.message ?? searchParams.get("error")}
      title="National Tutoring Observatory"
      description="You've been invited to the National Tutoring Observatory annotation tool."
      showCredits={false}
    />
  );
}
