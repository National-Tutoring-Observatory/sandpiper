import type { Route } from "../api/api.types";
import { getCostEstimate } from "./billing.services";
import type { CostEstimateInput } from "./billing.types";

const controller: Route["controller"] = {
  create: async ({ body }, context) => {
    return getCostEstimate(body as CostEstimateInput, context);
  },
};

export default controller;
