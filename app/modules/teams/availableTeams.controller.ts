import type { Route } from "../api/api.types";
import { getAvailableTeams } from "./teams.services";
import type { GetAvailableTeamsInput } from "./teams.types";

const controller: Route["controller"] = {
  list: async ({ query }, context) => {
    const { include } = query as GetAvailableTeamsInput;
    return getAvailableTeams({ include }, context);
  },
};

export default controller;
