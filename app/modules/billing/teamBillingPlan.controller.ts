import type { Route } from "../api/api.types";
import { assignTeamBillingPlan } from "./billing.services";
import type { AssignTeamBillingPlanInput } from "./billing.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { teamId } = params;
    const { planId } = body as Omit<AssignTeamBillingPlanInput, "teamId">;
    return assignTeamBillingPlan({ teamId, planId }, context);
  },
};

export default controller;
