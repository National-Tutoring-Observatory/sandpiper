import type { Route } from "../api/api.types";
import { handleStripeWebhook } from "./billing.services";

const controller: Route["controller"] = {
  create: async (_args, { req }) => {
    return handleStripeWebhook(req.body, req.get("stripe-signature"));
  },
};

export default controller;
