import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import migrationRunsController from "./migrationRuns.controller.js";
import migrationsController from "./migrations.controller.js";

const middleware = [isAuthenticated];

registerApi([
  {
    basePath: "/migrations",
    controller: migrationsController,
    list: { middleware },
  },
  {
    basePath: "/migrations/:migrationId/runs",
    controller: migrationRunsController,
    create: { middleware },
  },
]);
