import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import filesController from "./files.controller.js";

const middleware = [isAuthenticated];

registerApi({
  basePath: "/projects/:projectId/files",
  controller: filesController,
  list: {
    query: {
      currentPage: z.coerce.number().int().min(1).optional(),
      searchValue: z.string().trim().max(100).optional(),
      sort: z.enum(["name", "-name", "createdAt", "-createdAt"]).optional(),
    },
    middleware,
  },
  create: {
    files: { maxFiles: 100, fileSizeLimit: 50 * 1024 * 1024 },
    body: { tags: z.array(z.string().regex(/^[a-f0-9]{24}$/)).optional() },
    middleware,
  },
});
