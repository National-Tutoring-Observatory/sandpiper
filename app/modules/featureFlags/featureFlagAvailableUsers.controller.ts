import type { Route } from "../api/api.types";
import { getAvailableFeatureFlagUsers } from "./featureFlags.services";
import type { GetAvailableFeatureFlagUsersInput } from "./featureFlags.types";

const controller: Route["controller"] = {
  list: async ({ params, query }, context) => {
    const { featureFlagId } = params;
    const { currentPage, searchValue, sort } = query as Omit<
      GetAvailableFeatureFlagUsersInput,
      "featureFlagId"
    >;
    return getAvailableFeatureFlagUsers(
      { featureFlagId, currentPage, searchValue, sort },
      context,
    );
  },
};

export default controller;
