import { z } from "zod";
import registerApi from "../api/helpers/registerApi";
import { isAuthenticated } from "../authentication/authentication.middleware";
import activeTeamsController from "./activeTeams.controller.js";
import activeTeamsExportController from "./activeTeamsExport.controller.js";
import costEstimatesController from "./costEstimates.controller.js";
import spendOverviewController from "./spendOverview.controller.js";
import spendOverviewExportController from "./spendOverviewExport.controller.js";
import stripeWebhookController from "./stripeWebhook.controller.js";
import teamBillingController from "./teamBilling.controller.js";
import teamBillingCreditsController from "./teamBillingCredits.controller.js";
import teamBillingPlanController from "./teamBillingPlan.controller.js";
import teamBillingTopUpsController from "./teamBillingTopUps.controller.js";
import teamBillingUserController from "./teamBillingUser.controller.js";

const middleware = [isAuthenticated];

const currentPage = z.coerce.number().int().min(1).optional();

const periodQuery = {
  period: z.enum(["7d", "30d", "3m"]).optional(),
};

const activeTeamsExportQuery = {
  sort: z.enum(["totalBilledCosts", "-totalBilledCosts"]).optional(),
  minSpend: z.coerce.number().min(0).optional(),
};

const teamBillingQuery = {
  creditsCurrentPage: currentPage,
  creditsSearchValue: z.string().trim().max(100).optional(),
  creditsSort: z
    .enum(["createdAt", "-createdAt", "amount", "-amount"])
    .optional(),
  userCostsCurrentPage: currentPage,
  userCostsSort: z
    .enum([
      "totalBilledCosts",
      "-totalBilledCosts",
      "runCosts",
      "-runCosts",
      "nonRunCosts",
      "-nonRunCosts",
    ])
    .optional(),
  spendGranularity: z.enum(["day", "week", "month"]).optional(),
};

const runDefinitionSchema = z.object({
  key: z.string(),
  modelCode: z.string(),
  prompt: z.looseObject({
    promptId: z.string(),
    version: z.number(),
  }),
});

registerApi([
  {
    basePath: "/billing/cost-estimates",
    controller: costEstimatesController,
    create: {
      body: {
        projectId: z.string(),
        sessionIds: z.array(z.string()),
        definitions: z.array(runDefinitionSchema),
        shouldRunVerification: z.boolean().optional(),
      },
      middleware,
      bodyLimit: "1mb",
    },
  },
  {
    basePath: "/webhooks/stripe",
    controller: stripeWebhookController,
    // Stripe signs the exact bytes it sends, so the body must stay unparsed.
    create: { hasRawBody: true, shouldSkipRateLimit: true },
  },
  {
    basePath: "/billing/spend-overview",
    controller: spendOverviewController,
    list: { query: periodQuery, middleware },
  },
  {
    basePath: "/billing/spend-overview/export",
    controller: spendOverviewExportController,
    list: { query: periodQuery, middleware },
  },
  {
    basePath: "/billing/active-teams",
    controller: activeTeamsController,
    list: { query: { ...activeTeamsExportQuery, currentPage }, middleware },
  },
  {
    basePath: "/billing/active-teams/export",
    controller: activeTeamsExportController,
    list: { query: activeTeamsExportQuery, middleware },
  },
  {
    basePath: "/teams/:teamId/billing",
    controller: teamBillingController,
    list: { query: teamBillingQuery, middleware },
  },
  {
    basePath: "/teams/:teamId/billing/credits",
    controller: teamBillingCreditsController,
    create: {
      body: {
        amount: z.number(),
        note: z.string().optional(),
        idempotencyKey: z.string(),
      },
      middleware,
    },
  },
  {
    basePath: "/teams/:teamId/billing/billing-user",
    controller: teamBillingUserController,
    create: { body: { userId: z.string() }, middleware },
  },
  {
    basePath: "/teams/:teamId/billing/plan",
    controller: teamBillingPlanController,
    create: { body: { planId: z.string() }, middleware },
  },
  {
    basePath: "/teams/:teamId/billing/top-ups",
    controller: teamBillingTopUpsController,
    create: { body: { amount: z.number() }, middleware },
  },
]);
