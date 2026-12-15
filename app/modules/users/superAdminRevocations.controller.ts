import type { Route } from "../api/api.types";
import { revokeSuperAdmin } from "./users.services";
import type { ChangeSuperAdminInput } from "./users.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { userId } = params;
    const { reason } = body as Pick<ChangeSuperAdminInput, "reason">;
    return revokeSuperAdmin({ userId, reason }, context);
  },
};

export default controller;
