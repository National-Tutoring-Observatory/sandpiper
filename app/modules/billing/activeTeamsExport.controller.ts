import type { Route } from "../api/api.types";
import { exportActiveTeams } from "./billing.services";
import type { ActiveTeamsInput } from "./billing.types";
import sendCsv from "./helpers/sendCsv";

const controller: Route["controller"] = {
  list: async ({ query }, context) => {
    const { data } = await exportActiveTeams(
      query as ActiveTeamsInput,
      context,
    );
    sendCsv(context.res, data);
    return { data: null };
  },
};

export default controller;
