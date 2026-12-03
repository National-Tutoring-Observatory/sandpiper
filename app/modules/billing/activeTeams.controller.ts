import type { Route } from "../api/api.types";
import { getActiveTeams } from "./billing.services";
import type { ActiveTeamsInput } from "./billing.types";

const controller: Route["controller"] = {
  list: async ({ query }, context) => {
    return getActiveTeams(query as ActiveTeamsInput, context);
  },
};

export default controller;
