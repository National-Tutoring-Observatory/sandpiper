import type { Route } from "../api/api.types";
import {
  createFeatureFlag,
  deleteFeatureFlag,
  getFeatureFlagById,
  getFeatureFlags,
} from "./featureFlags.services";
import type { CreateFeatureFlagInput } from "./featureFlags.types";

const controller: Route["controller"] = {
  list: async (_args, context) => {
    return getFeatureFlags(context);
  },
  create: async ({ body }, context) => {
    const { name } = body as CreateFeatureFlagInput;
    return createFeatureFlag({ name }, context);
  },
  read: async ({ params }, context) => {
    const { featureFlagId } = params;
    return getFeatureFlagById({ featureFlagId }, context);
  },
  delete: async ({ params }, context) => {
    const { featureFlagId } = params;
    return deleteFeatureFlag({ featureFlagId }, context);
  },
};

export default controller;
