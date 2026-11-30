import type { Route } from "../api/api.types";
import { getHealthStatus } from "./app.services";

const controller: Route["controller"] = {
  list: async () => getHealthStatus(),
};

export default controller;
