import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import controller from "./annotations.controller.js";

registerApi({
  basePath: "/annotations/:runId/:sessionId/:utteranceId",
  controller,
  update: {
    param: "annotationIndex",
    body: {
      markedAs: z.enum(["UP_VOTED", "DOWN_VOTED"]).optional(),
      votingReason: z.string().optional(),
    },
    middleware: [isAuthenticated],
  },
});
