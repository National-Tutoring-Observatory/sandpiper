import type { Route } from "../api/api.types";
import { acceptTerms } from "./authentication.services";

const controller: Route["controller"] = {
  create: async (_args, context) => acceptTerms(context),
};

export default controller;
