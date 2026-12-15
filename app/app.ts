import { createRequestHandler } from "@react-router/express";
import type { Request } from "express";
import express from "express";
import "react-router";
import "~/modules/annotations/annotations.api";
import getRoutes from "~/modules/api/helpers/getApis";
import "~/modules/api/v1.api";
import "~/modules/app/app.api";
import "~/modules/audits/audits.api";
import "~/modules/authentication/authentication.api";
import "~/modules/billing/billing.api";
import "~/modules/codebooks/codebooks.api";
import "~/modules/datasets/datasets.api";
import "~/modules/evaluations/evaluations.api";
import "~/modules/featureFlags/featureFlags.api";
import "~/modules/files/files.api";
import "~/modules/humanAnnotations/humanAnnotations.api";
import "~/modules/migrations/migrations.api";
import "~/modules/prompts/prompts.api";
import "~/modules/sessions/sessions.api";
import maintenanceMiddleware from "~/modules/systemSettings/maintenanceMiddleware";
import "~/modules/teams/teams.api";
import "~/modules/tokens/tokens.api";
import "~/modules/users/users.api";

declare module "react-router" {
  // eslint-disable-next-line @typescript-eslint/no-empty-object-type
  interface AppLoadContext {}
}

export const app = express();

app.use(maintenanceMiddleware);

getRoutes(app);

app.use((req, res, next) => {
  if (req.path.startsWith("/socket.io/")) {
    return next();
  }
  if (req.path.startsWith("/api/sockets")) {
    return next();
  }
  return createRequestHandler({
    build: () => import("virtual:react-router/server-build"),
    getLoadContext(req: Request) {
      return {
        io: req.io,
      };
    },
  })(req, res, next);
});
