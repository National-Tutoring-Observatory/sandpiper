import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import { AUDIT_ACTIONS } from "./audit.types";
import auditsController from "./audits.controller.js";

registerApi({
  basePath: "/audits",
  controller: auditsController,
  list: {
    query: {
      currentPage: z.coerce.number().int().min(1).optional(),
      searchValue: z.string().trim().max(100).optional(),
      sort: z.enum(["createdAt", "-createdAt"]).optional(),
      actions: z
        .string()
        .transform((value) => value.split(","))
        .pipe(z.array(z.enum(AUDIT_ACTIONS)))
        .optional(),
    },
    middleware: [isAuthenticated],
  },
});
