import type { Route } from "../api/api.types";
import { runMigration } from "./migrations.services";

const controller: Route["controller"] = {
  create: async ({ params }, context) => {
    const { migrationId } = params;
    return runMigration({ migrationId }, context);
  },
};

export default controller;
