import type { Route } from "../api/api.types";
import { startTeamTopUp } from "./billing.services";
import type { StartTeamTopUpInput } from "./billing.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { teamId } = params;
    const { amount } = body as Omit<StartTeamTopUpInput, "teamId">;
    return startTeamTopUp({ teamId, amount }, context);
  },
};

export default controller;
