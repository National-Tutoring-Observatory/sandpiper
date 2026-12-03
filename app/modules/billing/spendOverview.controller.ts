import type { Route } from "../api/api.types";
import { getSpendOverview } from "./billing.services";
import type { SpendOverviewInput } from "./billing.types";

const controller: Route["controller"] = {
  list: async ({ query }, context) => {
    return getSpendOverview(query as SpendOverviewInput, context);
  },
};

export default controller;
