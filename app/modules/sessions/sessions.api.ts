import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import sessionsController from "./sessions.controller.js";
import sessionsListController from "./sessionsList.controller.js";
import sessionsReRunController from "./sessionsReRun.controller.js";
import sessionTagsController from "./sessionTags.controller.js";

const middleware = [isAuthenticated];

const basePath = "/projects/:projectId/sessions";

const objectId = z.string().regex(/^[a-f0-9]{24}$/);

registerApi([
  {
    basePath,
    controller: sessionsController,
    list: {
      query: {
        currentPage: z.coerce.number().int().min(1).optional(),
        searchValue: z.string().trim().max(100).optional(),
        sort: z.enum(["name", "-name", "createdAt", "-createdAt"]).optional(),
        tags: z
          .string()
          .transform((value) => value.split(","))
          .pipe(z.array(objectId))
          .optional(),
      },
      middleware,
    },
  },
  {
    basePath: "/projects/:projectId/sessions-list",
    controller: sessionsListController,
    list: { middleware },
  },
  {
    basePath: `${basePath}/tags`,
    controller: sessionTagsController,
    create: {
      body: { sessions: z.array(objectId).min(1), tags: z.array(objectId) },
      middleware,
    },
  },
  {
    basePath: `${basePath}/re-run`,
    controller: sessionsReRunController,
    create: { middleware },
  },
]);
