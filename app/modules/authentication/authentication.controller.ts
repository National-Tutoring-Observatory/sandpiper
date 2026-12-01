import type { Route } from "../api/api.types";
import {
  getAuthenticatedUser,
  logout,
  startLogin,
} from "./authentication.services";
import type { StartLoginInput } from "./authentication.types";

const controller: Route["controller"] = {
  list: async (_args, context) => getAuthenticatedUser(context),
  create: async ({ body }, context) => {
    const { provider, returnTo, inviteId } = body as StartLoginInput;
    return startLogin({ provider, returnTo, inviteId }, context);
  },
  delete: async (_args, context) => logout(context),
};

export default controller;
