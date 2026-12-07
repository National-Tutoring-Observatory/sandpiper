import type { Route } from "../api/api.types";
import { tagProjectSessions } from "./sessions.services";
import type { TagProjectSessionsInput } from "./sessions.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { projectId } = params;
    const { sessions, tags } = body as Omit<
      TagProjectSessionsInput,
      "projectId"
    >;
    return tagProjectSessions({ projectId, sessions, tags }, context);
  },
};

export default controller;
