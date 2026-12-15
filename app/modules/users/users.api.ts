import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import availableTeamUsersController from "./availableTeamUsers.controller.js";
import superAdminController from "./superAdmin.controller.js";
import superAdminRevocationsController from "./superAdminRevocations.controller.js";
import teamMembersController from "./teamMembers.controller.js";
import usersController from "./users.controller.js";
import { isSuperAdmin } from "./users.middleware";

const middleware = [isAuthenticated];
const superAdminMiddleware = [isAuthenticated, isSuperAdmin];

const reason = z.string().trim().min(1, "Reason is required");

const pageQuery = {
  currentPage: z.coerce.number().int().min(1).optional(),
  searchValue: z.string().trim().optional(),
};

registerApi([
  {
    basePath: "/users",
    controller: usersController,
    list: {
      query: {
        ...pageQuery,
        sort: z
          .enum([
            "username",
            "-username",
            "name",
            "-name",
            "createdAt",
            "-createdAt",
          ])
          .optional(),
      },
      middleware: superAdminMiddleware,
    },
    update: {
      param: "userId",
      body: { name: z.string().trim(), email: z.string().trim() },
      middleware: superAdminMiddleware,
    },
  },
  {
    basePath: "/users/:userId/super-admin",
    controller: superAdminController,
    create: { body: { reason }, middleware: superAdminMiddleware },
  },
  {
    basePath: "/users/:userId/super-admin/revoke",
    controller: superAdminRevocationsController,
    create: { body: { reason }, middleware: superAdminMiddleware },
  },
  {
    basePath: "/teams/:teamId/available-users",
    controller: availableTeamUsersController,
    list: { query: pageQuery, middleware },
  },
  {
    basePath: "/teams/:teamId/members",
    controller: teamMembersController,
    list: { query: pageQuery, middleware },
  },
]);
