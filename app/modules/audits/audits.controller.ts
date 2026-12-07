import type { Route } from "../api/api.types";
import type { GetAuditsInput } from "./audit.types";
import { getAudits } from "./audits.services";

const controller: Route["controller"] = {
  list: async ({ query }, context) => {
    const { currentPage, searchValue, sort, actions } = query as GetAuditsInput;
    return getAudits({ currentPage, searchValue, sort, actions }, context);
  },
};

export default controller;
