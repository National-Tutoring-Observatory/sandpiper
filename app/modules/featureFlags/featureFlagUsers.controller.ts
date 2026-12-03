import type { Route } from "../api/api.types";
import {
  addFeatureFlagUsers,
  getFeatureFlagUsers,
  removeFeatureFlagUser,
} from "./featureFlags.services";
import type { AddFeatureFlagUsersInput } from "./featureFlags.types";

const controller: Route["controller"] = {
  list: async ({ params }, context) => {
    const { featureFlagId } = params;
    return getFeatureFlagUsers({ featureFlagId }, context);
  },
  create: async ({ params, body }, context) => {
    const { featureFlagId } = params;
    const { userIds } = body as Pick<AddFeatureFlagUsersInput, "userIds">;
    return addFeatureFlagUsers({ featureFlagId, userIds }, context);
  },
  delete: async ({ params }, context) => {
    const { featureFlagId, userId } = params;
    return removeFeatureFlagUser({ featureFlagId, userId }, context);
  },
};

export default controller;
