import type { Route } from "../api/api.types";
import { reportCspViolations } from "./app.services";

const controller: Route["controller"] = {
  create: async (_args, { req, res }) => {
    reportCspViolations(req.body);
    // handleRoute skips its own JSON response once headers are sent.
    res.status(204).end();
    return { data: null };
  },
};

export default controller;
