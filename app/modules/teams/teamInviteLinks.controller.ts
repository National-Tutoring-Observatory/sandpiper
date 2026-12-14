import type { Route } from "../api/api.types";
import {
  createTeamInviteLink,
  getTeamInviteLinkDetails,
  getTeamInviteLinks,
} from "./teams.services";
import type {
  CreateTeamInviteLinkInput,
  GetTeamInviteLinksInput,
} from "./teams.types";

const controller: Route["controller"] = {
  list: async ({ params, query }, context) => {
    const { teamId } = params;
    const { currentPage, searchValue, sort } = query as Omit<
      GetTeamInviteLinksInput,
      "teamId"
    >;
    return getTeamInviteLinks(
      { teamId, currentPage, searchValue, sort },
      context,
    );
  },
  create: async ({ params, body }, context) => {
    const { teamId } = params;
    const { name, maxUses } = body as Omit<CreateTeamInviteLinkInput, "teamId">;
    return createTeamInviteLink({ teamId, name, maxUses }, context);
  },
  read: async ({ params }, context) => {
    const { teamId, inviteLinkId } = params;
    return getTeamInviteLinkDetails({ teamId, inviteLinkId }, context);
  },
};

export default controller;
