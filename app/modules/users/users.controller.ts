import type { Route } from "../api/api.types";
import { getUsers, updateUser } from "./users.services";
import type { GetUsersInput, UpdateUserInput } from "./users.types";

const controller: Route["controller"] = {
  list: async ({ query }, context) => {
    const { currentPage, searchValue, sort } = query as GetUsersInput;
    return getUsers({ currentPage, searchValue, sort }, context);
  },
  update: async ({ params, body }, context) => {
    const { userId } = params;
    const { name, email } = body as Omit<UpdateUserInput, "userId">;
    return updateUser({ userId, name, email }, context);
  },
};

export default controller;
