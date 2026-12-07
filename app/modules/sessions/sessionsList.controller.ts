import type { Route } from "../api/api.types";
import { getConvertedSessions } from "./sessions.services";

const controller: Route["controller"] = {
  list: async ({ params }, context) => {
    const { projectId } = params;
    return getConvertedSessions({ projectId }, context);
  },
};

export default controller;
