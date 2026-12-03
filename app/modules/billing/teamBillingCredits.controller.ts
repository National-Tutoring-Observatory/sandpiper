import type { Route } from "../api/api.types";
import { addTeamCredits } from "./billing.services";
import type { AddTeamCreditsInput } from "./billing.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { teamId } = params;
    const { amount, note, idempotencyKey } = body as Omit<
      AddTeamCreditsInput,
      "teamId"
    >;
    return addTeamCredits({ teamId, amount, note, idempotencyKey }, context);
  },
};

export default controller;
