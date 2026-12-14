import {
  data,
  redirect,
  useOutletContext,
  useSearchParams,
} from "react-router";
import { toast } from "sonner";
import trackServerEvent from "~/modules/analytics/helpers/trackServerEvent.server";
import { useSearchQueryParams } from "~/modules/app/hooks/useSearchQueryParams";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog from "~/modules/dialogs/addDialog";
import TeamAuthorization from "../authorization";
import ConfirmRevokeInviteDialog from "../components/confirmRevokeInviteDialog";
import TeamInviteLinks from "../components/teamInviteLinks";
import { TeamInviteService } from "../teamInvites";
import type { TeamInvite } from "../teamInvites.types";
import type { Team } from "../teams.types";
import type { Route } from "./+types/teamInviteLinks.route";
import CreateTeamInviteLinkDialogContainer from "./createTeamInviteLinkDialog.container";

type InviteLinkCreator = { name: string; username: string };

type InviteLinkWithCreator = TeamInvite & {
  creator: InviteLinkCreator | null;
};

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireAuth({ request });
  if (!TeamAuthorization.Invites.canView(user, params.teamId)) {
    return redirect(`/teams/${params.teamId}`);
  }

  return {};
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireAuth({ request });

  const { intent, payload = {} } = await request.json();

  if (intent === "CREATE_TEAM_INVITE_LINK") {
    if (!TeamAuthorization.Invites.canCreate(user, params.teamId)) {
      return data({ errors: { general: "Forbidden" } }, { status: 403 });
    }
    const name = typeof payload.name === "string" ? payload.name.trim() : "";
    const maxUses = Number(payload.maxUses);
    if (!name || name.length > 100) {
      return data(
        { errors: { name: "Name is required (1–100 chars)" } },
        { status: 400 },
      );
    }
    if (!Number.isInteger(maxUses) || maxUses < 1 || maxUses > 500) {
      return data(
        { errors: { maxUses: "Max uses must be 1–500" } },
        { status: 400 },
      );
    }
    const invite = await TeamInviteService.create({
      team: params.teamId,
      name,
      maxUses,
      createdBy: user._id,
    });
    trackServerEvent({
      name: "team_invite_link_created",
      userId: user._id,
      params: { team_id: params.teamId, max_uses: maxUses },
    });
    return data({ success: true, invite });
  }

  if (intent === "REVOKE_TEAM_INVITE_LINK") {
    if (!TeamAuthorization.Invites.canRevoke(user, params.teamId)) {
      return data({ errors: { general: "Forbidden" } }, { status: 403 });
    }
    const inviteLinkId =
      typeof payload.inviteLinkId === "string" ? payload.inviteLinkId : "";
    const existing = await TeamInviteService.findOne({
      _id: inviteLinkId,
      team: params.teamId,
    });
    if (!existing) {
      return data({ errors: { general: "Not found" } }, { status: 404 });
    }
    const updated = await TeamInviteService.revokeById(inviteLinkId, user._id);
    return data({ success: true, invite: updated });
  }

  return data({ errors: { intent: "Invalid intent" } }, { status: 400 });
}

export default function TeamInviteLinksRoute() {
  const ctx = useOutletContext<{ team: Team }>();
  const [searchParams] = useSearchParams();

  const {
    searchValue,
    setSearchValue,
    currentPage,
    setCurrentPage,
    sortValue,
    setSortValue,
    isSyncing,
  } = useSearchQueryParams({
    searchValue: "",
    currentPage: 1,
    sortValue: "-createdAt",
    filters: {},
  });

  const inviteLinksApi = `/api/teams/${ctx.team._id}/invite-links`;
  const inviteLinks = useCache({
    api: inviteLinksApi,
    query: {
      currentPage,
      searchValue: searchParams.get("searchValue") || undefined,
      sort: sortValue || undefined,
    },
  });

  const invites = (inviteLinks.data ?? []) as InviteLinkWithCreator[];
  const createdByById = Object.fromEntries(
    invites
      .filter((invite) => invite.creator)
      .map((invite) => [invite.createdBy, invite.creator]),
  ) as Record<string, InviteLinkCreator>;

  const onCreateClicked = () => {
    addDialog(<CreateTeamInviteLinkDialogContainer teamId={ctx.team._id} />);
  };

  const onCopyClicked = (invite: TeamInvite) => {
    navigator.clipboard.writeText(
      `${window.location.origin}/join/${invite.slug}`,
    );
    toast.success("Link copied");
  };

  const onRevokeClicked = (invite: TeamInvite) => {
    addDialog(
      <ConfirmRevokeInviteDialog
        inviteName={invite.name}
        onConfirm={() => {
          inviteLinks.mutate(
            { api: `${inviteLinksApi}/${invite._id}/revoke`, method: "POST" },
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
    <TeamInviteLinks
      invites={invites}
      totalPages={inviteLinks.totalPages ?? 1}
      currentPage={currentPage}
      searchValue={searchValue}
      sortValue={sortValue}
      isSyncing={isSyncing || inviteLinks.isFetching}
      createdByById={createdByById}
      onCreateClicked={onCreateClicked}
      onCopyClicked={onCopyClicked}
      onRevokeClicked={onRevokeClicked}
      onSearchValueChanged={setSearchValue}
      onPaginationChanged={setCurrentPage}
      onSortValueChanged={setSortValue}
    />
  );
}
