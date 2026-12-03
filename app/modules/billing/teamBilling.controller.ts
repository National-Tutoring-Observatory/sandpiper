import type { Route } from "../api/api.types";
import { getTeamBilling } from "./billing.services";
import type { TeamBillingInput } from "./billing.types";

const controller: Route["controller"] = {
  list: async ({ params, query }, context) => {
    const { teamId } = params;
    return getTeamBilling(
      { ...(query as Omit<TeamBillingInput, "teamId">), teamId },
      context,
    );
  },
};

export default controller;
