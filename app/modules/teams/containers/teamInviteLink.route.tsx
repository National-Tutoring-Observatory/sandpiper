import { data, redirect } from "react-router";
import { toast } from "sonner";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog from "~/modules/dialogs/addDialog";
import type { User } from "~/modules/users/users.types";
import TeamAuthorization from "../authorization";
import ConfirmRevokeInviteDialog from "../components/confirmRevokeInviteDialog";
import TeamInviteLink from "../components/teamInviteLink";
import { TeamInviteService } from "../teamInvites";
import type { TeamInvite } from "../teamInvites.types";
import type { Route } from "./+types/teamInviteLink.route";

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireAuth({ request });
  if (!TeamAuthorization.Invites.canView(user, params.teamId)) {
    return redirect(`/teams/${params.teamId}`);
  }

  const invite = await TeamInviteService.findOne({
    _id: params.inviteLinkId,
    team: params.teamId,
  });
  if (!invite) return redirect(`/teams/${params.teamId}/invite-links`);

  return {};
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireAuth({ request });

  if (!TeamAuthorization.Invites.canRevoke(user, params.teamId)) {
    return data({ errors: { general: "Forbidden" } }, { status: 403 });
  }

  const { intent } = await request.json();
  if (intent !== "REVOKE_TEAM_INVITE_LINK") {
    return data({ errors: { intent: "Invalid intent" } }, { status: 400 });
  }

  const invite = await TeamInviteService.findOne({
    _id: params.inviteLinkId,
    team: params.teamId,
  });
  if (!invite) {
    return data({ errors: { general: "Not found" } }, { status: 404 });
  }

  const updated = await TeamInviteService.revokeById(invite._id, user._id);
  return data({ success: true, invite: updated });
}

export default function TeamInviteLinkRoute({ params }: Route.ComponentProps) {
  const inviteLink = useCache({
    api: `/api/teams/${params.teamId}/invite-links/${params.inviteLinkId}`,
  });

  if (!inviteLink.data) return null;

  const { invite, signups, creatorLabel } = inviteLink.data as {
    invite: TeamInvite;
    signups: User[];
    creatorLabel: string;
  };

  const onCopyClicked = () => {
    navigator.clipboard.writeText(
      `${window.location.origin}/join/${invite.slug}`,
    );
    toast.success("Link copied");
  };

  const onRevokeClicked = () => {
    addDialog(
      <ConfirmRevokeInviteDialog
        inviteName={invite.name}
        onConfirm={() => {
          inviteLink.mutate(
            {
              api: `/api/teams/${params.teamId}/invite-links/${invite._id}/revoke`,
              method: "POST",
            },
            {
              onSuccess: () => toast.success("Invite link revoked"),
              onError: (error) =>
                toast.error(error.message || "An error occurred"),
            },
          );
        }}
      />,
    );
  };

  return (
    <TeamInviteLink
      invite={invite}
      signups={signups}
      creatorLabel={creatorLabel}
      onCopyClicked={onCopyClicked}
      onRevokeClicked={onRevokeClicked}
    />
  );
}
