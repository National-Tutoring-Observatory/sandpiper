import type { Route } from "../api/api.types";
import { reRunProjectSessions } from "./sessions.services";

const controller: Route["controller"] = {
  create: async ({ params }, context) => {
    const { projectId } = params;
    return reRunProjectSessions({ projectId }, context);
  },
};

export default controller;
