import type { Route } from "../api/api.types";
import { requestTeamAccess } from "./teams.services";
import type { RequestTeamAccessInput } from "./teams.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { teamId } = params;
    const { reason, option } = body as Omit<RequestTeamAccessInput, "teamId">;
    return requestTeamAccess({ teamId, reason, option }, context);
  },
};

export default controller;
