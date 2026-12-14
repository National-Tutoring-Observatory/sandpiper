import type { Route } from "../api/api.types";
import { revokeTeamInviteLink } from "./teams.services";

const controller: Route["controller"] = {
  create: async ({ params }, context) => {
    const { teamId, inviteLinkId } = params;
    return revokeTeamInviteLink({ teamId, inviteLinkId }, context);
  },
};

export default controller;
