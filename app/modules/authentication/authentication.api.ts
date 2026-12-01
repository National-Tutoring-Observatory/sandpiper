import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import authenticationController from "./authentication.controller.js";
import { isAuthenticated } from "./authentication.middleware";
import onboardingController from "./onboarding.controller.js";
import onboardingTermsController from "./onboardingTerms.controller.js";

registerApi([
  {
    basePath: "/authentication",
    controller: authenticationController,
    list: {},
    create: {
      body: {
        provider: z.enum(["github", "orcid"]),
        returnTo: z.string().optional(),
        inviteId: z.string().optional(),
      },
    },
    delete: {},
  },
  {
    basePath: "/onboarding/terms",
    controller: onboardingTermsController,
    create: { middleware: [isAuthenticated] },
  },
  {
    basePath: "/onboarding",
    controller: onboardingController,
    create: {
      body: {
        institution: z.string(),
        userRole: z.string(),
        useCases: z.array(z.string()),
        scholarshipInterest: z.boolean(),
      },
      middleware: [isAuthenticated],
    },
  },
]);
