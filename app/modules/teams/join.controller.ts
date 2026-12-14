import type { Route } from "../api/api.types";
import { joinTeam } from "./teams.services";

const controller: Route["controller"] = {
  create: async ({ params }, context) => {
    const { slug } = params;
    return joinTeam({ slug }, context);
  },
};

export default controller;
