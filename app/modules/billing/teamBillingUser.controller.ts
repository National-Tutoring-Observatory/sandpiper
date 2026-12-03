import type { Route } from "../api/api.types";
import { setTeamBillingUser } from "./billing.services";
import type { SetTeamBillingUserInput } from "./billing.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { teamId } = params;
    const { userId } = body as Omit<SetTeamBillingUserInput, "teamId">;
    return setTeamBillingUser({ teamId, userId }, context);
  },
};

export default controller;
