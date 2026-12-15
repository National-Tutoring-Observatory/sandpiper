import type { Route } from "../api/api.types";
import { getAvailableTeamUsers } from "./users.services";
import type { GetUsersForTeamInput } from "./users.types";

const controller: Route["controller"] = {
  list: async ({ params, query }, context) => {
    const { teamId } = params;
    const { currentPage, searchValue } = query as Omit<
      GetUsersForTeamInput,
      "teamId"
    >;
    return getAvailableTeamUsers({ teamId, currentPage, searchValue }, context);
  },
};

export default controller;
