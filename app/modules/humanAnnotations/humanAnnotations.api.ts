import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import annotationTemplateController from "./annotationTemplate.controller.js";
import analysisController from "./humanAnnotationAnalysis.controller.js";
import humanAnnotationsController from "./humanAnnotations.controller.js";

const middleware = [isAuthenticated];

const csvBody = {
  headers: z.array(z.string()),
  sessionIds: z.array(z.string()),
};

registerApi([
  {
    basePath: "/run-sets/:runSetId/human-annotations",
    controller: humanAnnotationsController,
    create: {
      files: {
        maxFiles: 1,
        fileSizeLimit: 50 * 1024 * 1024,
        // Windows reports .csv files as application/vnd.ms-excel when Excel is installed.
        mimeTypes: ["text/csv", "application/vnd.ms-excel"],
      },
      body: { ...csvBody, annotators: z.array(z.string()) },
      middleware,
    },
  },
  {
    basePath: "/run-sets/:runSetId/human-annotations/analysis",
    controller: analysisController,
    create: { body: csvBody, bodyLimit: "1mb", middleware },
  },
  {
    basePath: "/run-sets/:runSetId/annotation-template",
    controller: annotationTemplateController,
    list: { query: { config: z.string() }, middleware },
  },
]);
