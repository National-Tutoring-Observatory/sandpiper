import type { Route } from "../api/api.types";
import { insertProjectMtmDataset } from "./datasets.services";

const controller: Route["controller"] = {
  create: async ({ params }, context) => {
    const { projectId } = params;
    return insertProjectMtmDataset({ projectId }, context);
  },
};

export default controller;
