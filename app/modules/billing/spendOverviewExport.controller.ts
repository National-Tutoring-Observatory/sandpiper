import type { Route } from "../api/api.types";
import { exportSpendOverview } from "./billing.services";
import type { SpendOverviewInput } from "./billing.types";
import sendCsv from "./helpers/sendCsv";

const controller: Route["controller"] = {
  list: async ({ query }, context) => {
    const { data } = await exportSpendOverview(
      query as SpendOverviewInput,
      context,
    );
    sendCsv(context.res, data);
    return { data: null };
  },
};

export default controller;
