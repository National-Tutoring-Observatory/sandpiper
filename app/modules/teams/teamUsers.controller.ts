import type { Route } from "../api/api.types";
import {
  addTeamUsers,
  getTeamUsers,
  removeTeamUser,
  updateTeamUser,
} from "./teams.services";
import type {
  AddTeamUsersInput,
  GetTeamUsersInput,
  UpdateTeamUserInput,
} from "./teams.types";

const controller: Route["controller"] = {
  list: async ({ params, query }, context) => {
    const { teamId } = params;
    const { searchValue, sort } = query as Omit<GetTeamUsersInput, "teamId">;
    return getTeamUsers({ teamId, searchValue, sort }, context);
  },
  create: async ({ params, body }, context) => {
    const { teamId } = params;
    const { users } = body as Pick<AddTeamUsersInput, "users">;
    return addTeamUsers({ teamId, users }, context);
  },
  update: async ({ params, body }, context) => {
    const { teamId, userId } = params;
    const { role } = body as Pick<UpdateTeamUserInput, "role">;
    return updateTeamUser({ teamId, userId, role }, context);
  },
  delete: async ({ params }, context) => {
    const { teamId, userId } = params;
    return removeTeamUser({ teamId, userId }, context);
  },
};

export default controller;
