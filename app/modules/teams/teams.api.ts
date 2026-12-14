import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import availableTeamsController from "./availableTeams.controller.js";
import joinController from "./join.controller.js";
import teamAccessController from "./teamAccess.controller.js";
import teamInviteLinkRevocationsController from "./teamInviteLinkRevocations.controller.js";
import teamInviteLinksController from "./teamInviteLinks.controller.js";
import teamProjectsController from "./teamProjects.controller.js";
import teamsController from "./teams.controller.js";
import { TEAM_ASSIGNMENT_OPTIONS, TEAM_ROLES } from "./teams.types";
import teamUserInvitesController from "./teamUserInvites.controller.js";
import teamUsersController from "./teamUsers.controller.js";

const middleware = [isAuthenticated];

const teamName = z.string().trim().min(1, "Team name is required").max(100);

const objectId = z.string().regex(/^[a-f0-9]{24}$/);

const role = z.enum(TEAM_ROLES);

registerApi([
  {
    basePath: "/teams",
    controller: teamsController,
    list: {
      query: {
        currentPage: z.coerce.number().int().min(1).optional(),
        searchValue: z.string().trim().max(100).optional(),
        sort: z.enum(["name", "-name", "createdAt", "-createdAt"]).optional(),
      },
      middleware,
    },
    create: { body: { name: teamName }, middleware },
    read: { param: "teamId", middleware },
    update: { param: "teamId", body: { name: teamName }, middleware },
  },
  {
    basePath: "/teams/:teamId/users",
    controller: teamUsersController,
    list: {
      query: {
        searchValue: z.string().trim().max(100).optional(),
        sort: z
          .enum(["username", "-username", "createdAt", "-createdAt"])
          .optional(),
      },
      middleware,
    },
    create: {
      body: {
        users: z.array(z.object({ userId: objectId, role })).min(1),
      },
      middleware,
    },
    update: { param: "userId", body: { role }, middleware },
    delete: { param: "userId", middleware },
  },
  {
    basePath: "/teams/:teamId/super-admin-access",
    controller: teamAccessController,
    create: {
      body: {
        reason: z.string().trim().min(1, "Reason is required").max(500),
        option: z.enum(TEAM_ASSIGNMENT_OPTIONS),
      },
      middleware,
    },
  },
  {
    basePath: "/teams/:teamId/user-invites",
    controller: teamUserInvitesController,
    create: {
      body: {
        name: z.string().trim().max(100).optional(),
        role,
      },
      middleware,
    },
  },
  {
    basePath: "/teams/:teamId/invite-links",
    controller: teamInviteLinksController,
    list: {
      query: {
        currentPage: z.coerce.number().int().min(1).optional(),
        searchValue: z.string().trim().max(100).optional(),
        sort: z
          .enum([
            "name",
            "-name",
            "createdAt",
            "-createdAt",
            "usedCount",
            "-usedCount",
          ])
          .optional(),
      },
      middleware,
    },
    create: {
      body: {
        name: z.string().trim().min(1, "Name is required").max(100),
        maxUses: z.number().int().min(1).max(500),
      },
      middleware,
    },
    read: { param: "inviteLinkId", middleware },
  },
  {
    basePath: "/teams/:teamId/invite-links/:inviteLinkId/revoke",
    controller: teamInviteLinkRevocationsController,
    create: { middleware },
  },
  {
    basePath: "/join/:slug",
    controller: joinController,
    create: { middleware },
  },
  {
    basePath: "/teams/:teamId/projects",
    controller: teamProjectsController,
    list: {
      query: {
        currentPage: z.coerce.number().int().min(1).optional(),
        searchValue: z.string().trim().max(100).optional(),
        sort: z.enum(["name", "-name", "createdAt", "-createdAt"]).optional(),
      },
      middleware,
    },
    create: {
      body: {
        name: z.string().trim().min(1, "Project name is required"),
      },
      middleware,
    },
  },
  {
    basePath: "/available-teams",
    controller: availableTeamsController,
    list: {
      query: {
        include: z
          .string()
          .regex(/^[a-f0-9]{24}$/)
          .optional(),
      },
      middleware,
    },
  },
]);
