import type { Route } from "../api/api.types";
import { getMigrations } from "./migrations.services";

const controller: Route["controller"] = {
  list: async (_args, context) => getMigrations(context),
};

export default controller;
