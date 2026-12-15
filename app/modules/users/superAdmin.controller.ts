import type { Route } from "../api/api.types";
import { assignSuperAdmin } from "./users.services";
import type { ChangeSuperAdminInput } from "./users.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { userId } = params;
    const { reason } = body as Pick<ChangeSuperAdminInput, "reason">;
    return assignSuperAdmin({ userId, reason }, context);
  },
};

export default controller;
