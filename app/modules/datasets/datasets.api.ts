import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import mtmDatasetController from "./mtmDataset.controller.js";

registerApi({
  basePath: "/projects/:projectId/mtm-dataset",
  controller: mtmDatasetController,
  create: { middleware: [isAuthenticated] },
});
