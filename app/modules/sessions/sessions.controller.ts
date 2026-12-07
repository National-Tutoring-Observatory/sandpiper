import type { Route } from "../api/api.types";
import { getSessions } from "./sessions.services";
import type { GetSessionsInput } from "./sessions.types";

const controller: Route["controller"] = {
  list: async ({ params, query }, context) => {
    const { projectId } = params;
    const { currentPage, searchValue, sort, tags } = query as Omit<
      GetSessionsInput,
      "projectId"
    >;
    return getSessions(
      { projectId, currentPage, searchValue, sort, tags },
      context,
    );
  },
};

export default controller;
