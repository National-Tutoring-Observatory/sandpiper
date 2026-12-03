import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import availableUsersController from "./featureFlagAvailableUsers.controller.js";
import featureFlagsController from "./featureFlags.controller.js";
import usersController from "./featureFlagUsers.controller.js";

const middleware = [isAuthenticated];

registerApi([
  {
    basePath: "/feature-flags",
    controller: featureFlagsController,
    list: { middleware },
    create: { body: { name: z.string() }, middleware },
    read: { param: "featureFlagId", middleware },
    delete: { param: "featureFlagId", middleware },
  },
  {
    basePath: "/feature-flags/:featureFlagId/users",
    controller: usersController,
    list: { middleware },
    create: {
      body: { userIds: z.array(z.string().regex(/^[a-f0-9]{24}$/)) },
      middleware,
    },
    delete: { param: "userId", middleware },
  },
  {
    basePath: "/feature-flags/:featureFlagId/available-users",
    controller: availableUsersController,
    list: {
      query: {
        currentPage: z.coerce.number().int().min(1).optional(),
        searchValue: z.string().trim().max(100).optional(),
        sort: z
          .enum(["username", "-username", "createdAt", "-createdAt"])
          .optional(),
      },
      middleware,
    },
  },
]);
