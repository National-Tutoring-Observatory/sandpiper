import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import adjudicationsController from "./evaluationAdjudications.controller.js";
import evaluationsController from "./evaluations.controller.js";

const middleware = [isAuthenticated];

const basePath = "/projects/:projectId/run-sets/:runSetId/evaluations";

registerApi([
  {
    basePath,
    controller: evaluationsController,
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
        name: z.string(),
        baseRun: z.string(),
        selectedRuns: z.array(z.string()),
        selectedAnnotationFields: z.array(z.string()),
      },
      middleware,
    },
    read: { param: "evaluationId", middleware },
  },
  {
    basePath: `${basePath}/:evaluationId/adjudications`,
    controller: adjudicationsController,
    create: {
      body: {
        selectedRuns: z.array(z.string()),
        modelCode: z.string(),
        promptId: z.string(),
        promptVersion: z.number().int(),
      },
      middleware,
    },
  },
]);
