import type { Route } from "../api/api.types";
import { inviteTeamUser } from "./teams.services";
import type { InviteTeamUserInput } from "./teams.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { teamId } = params;
    const { name, role } = body as Omit<InviteTeamUserInput, "teamId">;
    return inviteTeamUser({ teamId, name, role }, context);
  },
};

export default controller;
