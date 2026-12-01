import type { Route } from "../api/api.types";
import { completeOnboarding } from "./authentication.services";
import type { CompleteOnboardingInput } from "./authentication.types";

const controller: Route["controller"] = {
  create: async ({ body }, context) => {
    const { institution, userRole, useCases, scholarshipInterest } =
      body as CompleteOnboardingInput;
    return completeOnboarding(
      { institution, userRole, useCases, scholarshipInterest },
      context,
    );
  },
};

export default controller;
