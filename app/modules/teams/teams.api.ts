import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import availableTeamsController from "./availableTeams.controller.js";
import teamsController from "./teams.controller.js";

const middleware = [isAuthenticated];

const teamName = z.string().trim().min(1, "Team name is required").max(100);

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
