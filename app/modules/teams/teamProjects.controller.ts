import type { Route } from "../api/api.types";
import { createTeamProject, getTeamProjects } from "./teams.services";
import type {
  CreateTeamProjectInput,
  GetTeamProjectsInput,
} from "./teams.types";

const controller: Route["controller"] = {
  list: async ({ params, query }, context) => {
    const { teamId } = params;
    const { currentPage, searchValue, sort } = query as Omit<
      GetTeamProjectsInput,
      "teamId"
    >;
    return getTeamProjects({ teamId, currentPage, searchValue, sort }, context);
  },
  create: async ({ params, body }, context) => {
    const { teamId } = params;
    const { name } = body as Pick<CreateTeamProjectInput, "name">;
    return createTeamProject({ teamId, name }, context);
  },
};

export default controller;
