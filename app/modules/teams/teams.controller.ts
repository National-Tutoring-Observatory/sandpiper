import type { Route } from "../api/api.types";
import { createTeam, getTeam, getTeams, updateTeam } from "./teams.services";
import type { GetTeamsInput, UpdateTeamInput } from "./teams.types";

const controller: Route["controller"] = {
  list: async ({ query }, context) => {
    const { currentPage, searchValue, sort } = query as GetTeamsInput;
    return getTeams({ currentPage, searchValue, sort }, context);
  },
  create: async ({ body }, context) => {
    const { name } = body as { name: string };
    return createTeam({ name }, context);
  },
  read: async ({ params }, context) => {
    const { teamId } = params;
    return getTeam({ teamId }, context);
  },
  update: async ({ params, body }, context) => {
    const { teamId } = params;
    const { name } = body as Pick<UpdateTeamInput, "name">;
    return updateTeam({ teamId, name }, context);
  },
};

export default controller;
