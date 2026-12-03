import express from "express";
import { Types } from "mongoose";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import getApis from "~/modules/api/helpers/getApis";
import { getAvailableProviders } from "~/modules/llm/modelRegistry";
import { ProjectService } from "~/modules/projects/project";
import { PromptService } from "~/modules/prompts/prompt";
import { PromptVersionService } from "~/modules/prompts/promptVersion";
import { calculateEstimate } from "~/modules/runSets/helpers/calculateEstimate";
import { SessionService } from "~/modules/sessions/session";
import { TeamService } from "~/modules/teams/team";
import type { Team } from "~/modules/teams/teams.types";
import { UserService } from "~/modules/users/user";
import type { User } from "~/modules/users/users.types";
import clearDocumentDB from "../../../../test/helpers/clearDocumentDB";
import loginUser from "../../../../test/helpers/loginUser";
import "../billing.api";
import { BillingLedgerEntryService } from "../billingLedgerEntry";
import { BillingPlanService } from "../billingPlan";
import { StripeService } from "../stripe";
import { TeamBillingService } from "../teamBilling";
import { TeamBillingBalanceService } from "../teamBillingBalance";
import { TeamBillingPlanService } from "../teamBillingPlan";

vi.mock("../stripe", () => ({
  StripeService: {
    constructWebhookEvent: vi.fn(),
    ensureCustomer: vi.fn(),
    createCheckoutSession: vi.fn(),
  },
}));

const testModel = getAvailableProviders()[0].models[0].code;

let server: Server | undefined;
let baseUrl: string;
let team: Team;
let admin: User;
let superAdmin: User;
let adminCookie: string;
let superAdminCookie: string;

async function request(
  method: string,
  path: string,
  {
    cookie,
    body,
    headers = {},
  }: { cookie?: string; body?: unknown; headers?: Record<string, string> } = {},
) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      ...headers,
    },
    body:
      body === undefined || typeof body === "string"
        ? body
        : JSON.stringify(body),
  });
  const isCsv = response.headers.get("content-type")?.startsWith("text/csv");
  return {
    status: response.status,
    headers: response.headers,
    body: isCsv ? await response.text() : await response.json(),
  };
}

function checkoutEvent(
  id: string,
  {
    metadata = { teamId: team._id, userId: admin._id },
    paymentStatus = "paid",
  }: { metadata?: Record<string, string>; paymentStatus?: string } = {},
) {
  return {
    type: "checkout.session.completed",
    data: {
      object: {
        id,
        metadata,
        amount_total: 2500,
        payment_status: paymentStatus,
      },
    },
  } as never;
}

async function seedSpend(teamId: string, totalBilledCosts: number) {
  await TeamBillingBalanceService.ensureInitialized(teamId);
  await TeamBillingBalanceService.reconcileToSnapshot({
    teamId,
    expectedBalance: 100 - totalBilledCosts,
    lastLedgerEntryAt: new Date(),
    currentVersion: 0,
    runningTotals: {
      totalCredits: 100,
      totalBilledCosts,
      totalRawCosts: totalBilledCosts * 0.8,
    },
  });
}

beforeEach(async () => {
  await clearDocumentDB();
  vi.clearAllMocks();
  vi.unstubAllEnvs();

  team = await TeamService.create({ name: "Test Team" });
  admin = await UserService.create({
    username: "admin",
    teams: [{ team: team._id, role: "ADMIN" }],
  });
  superAdmin = await UserService.create({
    username: "super",
    role: "SUPER_ADMIN",
    teams: [],
  });
  adminCookie = await loginUser(admin._id);
  superAdminCookie = await loginUser(superAdmin._id);

  const app = express();
  getApis(app);
  server = await new Promise<Server>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

afterEach(async () => {
  await new Promise((resolve) => server?.close(resolve));
  server = undefined;
});

describe("POST /billing/cost-estimates", () => {
  let body: Record<string, unknown>;
  let sessionInputTokens: number;
  let promptId: string;

  beforeEach(async () => {
    const project = await ProjectService.create({
      name: "Test Project",
      createdBy: admin._id,
      team: team._id,
    });
    const session = await SessionService.create({
      name: "Test Session",
      project: project._id,
      inputTokens: 1000,
    });
    sessionInputTokens = session.inputTokens ?? 0;
    const prompt = await PromptService.create({
      name: "Test Prompt",
      annotationType: "PER_UTTERANCE",
    });
    promptId = prompt._id;
    await PromptVersionService.create({
      prompt: prompt._id,
      version: 1,
      userPrompt: "Test prompt content",
      annotationSchema: [],
    });
    await BillingPlanService.create({
      name: "Default",
      markupRate: 1.5,
      isDefault: true,
    });
    await TeamBillingService.setupTeamBilling(team._id);
    await TeamBillingService.assignInitialCredits(team._id, admin._id);

    body = {
      projectId: project._id,
      sessionIds: [session._id],
      definitions: [
        {
          key: "test",
          modelCode: testModel,
          prompt: { promptId, promptName: "Test Prompt", version: 1 },
        },
      ],
      shouldRunVerification: false,
    };
  });

  it("requires authentication", async () => {
    const response = await request("POST", "/billing/cost-estimates", {
      body,
    });
    expect(response.status).toBe(401);
  });

  it("returns the estimate with the team's markup and balance", async () => {
    const response = await request("POST", "/billing/cost-estimates", {
      cookie: adminCookie,
      body,
    });

    const promptVersion = await PromptVersionService.findOne({
      prompt: promptId,
      version: 1,
    });
    const rawEstimate = calculateEstimate(
      [
        {
          modelCode: testModel,
          prompt: { inputTokens: promptVersion?.inputTokens },
        },
      ],
      [{ inputTokens: sessionInputTokens }],
      { shouldRunVerification: false },
    );

    expect(response.body.data.estimatedCost).toBeCloseTo(
      rawEstimate.estimatedCost * 1.5,
      5,
    );
    expect(response.body.data.estimatedTimeSeconds).toBeGreaterThan(0);
    expect(response.body.data.balance).toBeGreaterThan(0);
  });

  it("returns 400 when projectId is missing", async () => {
    const { projectId: _projectId, ...rest } = body;
    const response = await request("POST", "/billing/cost-estimates", {
      cookie: adminCookie,
      body: rest,
    });
    expect(response.status).toBe(400);
  });

  it("returns 404 when the project does not exist", async () => {
    const response = await request("POST", "/billing/cost-estimates", {
      cookie: adminCookie,
      body: { ...body, projectId: new Types.ObjectId().toString() },
    });
    expect(response.status).toBe(404);
  });

  it("returns 403 when the user cannot view the project", async () => {
    const other = await UserService.create({ username: "other", teams: [] });
    const response = await request("POST", "/billing/cost-estimates", {
      cookie: await loginUser(other._id),
      body,
    });
    expect(response.status).toBe(403);
  });
});

describe("POST /webhooks/stripe", () => {
  const postWebhook = (signature?: string) =>
    request("POST", "/webhooks/stripe", {
      body: '{"id": "evt_1"}',
      headers: signature ? { "stripe-signature": signature } : {},
    });

  it("returns 400 when the signature header is missing", async () => {
    const response = await postWebhook();
    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe("Missing signature");
  });

  it("returns 400 when signature verification fails", async () => {
    vi.mocked(StripeService.constructWebhookEvent).mockImplementation(() => {
      throw new Error("Webhook signature verification failed");
    });

    const response = await postWebhook("bad-sig");
    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe("Invalid signature");
  });

  it("verifies the unparsed body and credits the team on checkout.session.completed", async () => {
    vi.mocked(StripeService.constructWebhookEvent).mockReturnValue(
      checkoutEvent("cs_test_123"),
    );

    const response = await postWebhook("valid-sig");

    expect(response.body.data).toEqual({ received: true });
    expect(StripeService.constructWebhookEvent).toHaveBeenCalledWith(
      '{"id": "evt_1"}',
      "valid-sig",
    );
    const ledger = await BillingLedgerEntryService.findByTeam(team._id);
    expect(ledger).toHaveLength(1);
    expect(ledger[0].idempotencyKey).toBe("stripe-checkout:cs_test_123");
    expect(ledger[0].amount).toBe(25);
    expect(ledger[0].source).toBe("stripe-topup");
    const balance = await TeamBillingBalanceService.findByTeam(team._id);
    expect(balance?.availableBalance).toBe(25);
  });

  it("ignores other event types", async () => {
    vi.mocked(StripeService.constructWebhookEvent).mockReturnValue({
      type: "payment_intent.succeeded",
      data: { object: {} },
    } as never);

    const response = await postWebhook("valid-sig");

    expect(response.body.data).toEqual({ received: true });
    expect(await BillingLedgerEntryService.findByTeam(team._id)).toHaveLength(
      0,
    );
  });

  it("ignores unpaid sessions", async () => {
    vi.mocked(StripeService.constructWebhookEvent).mockReturnValue(
      checkoutEvent("cs_unpaid", { paymentStatus: "unpaid" }),
    );

    await postWebhook("valid-sig");

    expect(await BillingLedgerEntryService.findByTeam(team._id)).toHaveLength(
      0,
    );
  });

  it("ignores sessions with incomplete metadata", async () => {
    vi.mocked(StripeService.constructWebhookEvent).mockReturnValue(
      checkoutEvent("cs_incomplete", { metadata: { teamId: team._id } }),
    );

    await postWebhook("valid-sig");

    expect(await BillingLedgerEntryService.findByTeam(team._id)).toHaveLength(
      0,
    );
  });

  it("credits a session only once when the webhook fires twice", async () => {
    vi.mocked(StripeService.constructWebhookEvent).mockReturnValue(
      checkoutEvent("cs_duplicate"),
    );

    await postWebhook("sig1");
    await postWebhook("sig2");

    expect(await BillingLedgerEntryService.findByTeam(team._id)).toHaveLength(
      1,
    );
  });

  it("credits a session only once when concurrent requests both pass the check", async () => {
    vi.mocked(StripeService.constructWebhookEvent).mockReturnValue(
      checkoutEvent("cs_concurrent"),
    );
    vi.spyOn(
      BillingLedgerEntryService,
      "findCreditByStripeSession",
    ).mockResolvedValue(null);

    const responses = await Promise.all([
      postWebhook("sig1"),
      postWebhook("sig2"),
    ]);

    expect(responses.map((r) => r.status)).toEqual([200, 200]);
    expect(await BillingLedgerEntryService.findByTeam(team._id)).toHaveLength(
      1,
    );
  });
});

describe("admin billing reports", () => {
  it("refuses users who are not super admins", async () => {
    for (const path of [
      "/billing/spend-overview",
      "/billing/spend-overview/export",
      "/billing/active-teams",
      "/billing/active-teams/export",
    ]) {
      const response = await request("GET", path, { cookie: adminCookie });
      expect(response.status).toBe(403);
    }
  });

  it("returns the spend overview", async () => {
    const response = await request("GET", "/billing/spend-overview?period=7d", {
      cookie: superAdminCookie,
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toHaveProperty("topTeams");
  });

  it("rejects an unknown period", async () => {
    const response = await request("GET", "/billing/spend-overview?period=1y", {
      cookie: superAdminCookie,
    });
    expect(response.status).toBe(400);
  });

  it("exports the spend overview as CSV", async () => {
    await BillingPlanService.create({
      name: "Default",
      markupRate: 1.5,
      isDefault: true,
    });
    await TeamBillingService.setupTeamBilling(team._id);
    await TeamBillingService.applyDebit({
      teamId: team._id,
      userId: admin._id,
      model: testModel,
      source: "annotation",
      inputTokens: 100,
      outputTokens: 50,
      rawAmount: 1,
      providerCost: 1,
      idempotencyKey: "debit-1",
    });

    const response = await request(
      "GET",
      "/billing/spend-overview/export?period=30d",
      { cookie: superAdminCookie },
    );

    expect(response.headers.get("content-disposition")).toMatch(
      /^attachment; filename="billing-ledger-30d-\d{4}-\d{2}-\d{2}\.csv"$/,
    );
    expect(response.body).toContain("Test Team");
  });

  it("lists active teams above the minimum spend", async () => {
    const lowSpender = await TeamService.create({ name: "Low Spender" });
    await seedSpend(team._id, 20);
    await seedSpend(lowSpender._id, 3);

    const filtered = await request("GET", "/billing/active-teams", {
      cookie: superAdminCookie,
    });
    const all = await request("GET", "/billing/active-teams?minSpend=0", {
      cookie: superAdminCookie,
    });

    expect(filtered.body.data).toHaveLength(1);
    expect(filtered.body.totalPages).toBe(1);
    expect(all.body.data).toHaveLength(2);
  });

  it("exports active teams as CSV", async () => {
    await seedSpend(team._id, 20);

    const response = await request(
      "GET",
      "/billing/active-teams/export?minSpend=10",
      { cookie: superAdminCookie },
    );

    expect(response.headers.get("content-type")).toMatch(/^text\/csv/);
    expect(response.body).toContain("Test Team");
  });
});

describe("GET /teams/:teamId/billing", () => {
  beforeEach(async () => {
    await BillingPlanService.create({
      name: "Default",
      markupRate: 1.5,
      isDefault: true,
    });
    await TeamBillingService.setupTeamBilling(team._id);
  });

  it("returns the billing page data for a team admin when billing is enabled", async () => {
    vi.stubEnv("BILLING_ENABLED", "true");

    const response = await request("GET", `/teams/${team._id}/billing`, {
      cookie: adminCookie,
    });

    expect(response.status).toBe(200);
    expect(response.body.data.team._id).toBe(team._id);
    expect(response.body.data.isBillingEnabled).toBe(true);
    expect(response.body.data.billingPlans).toEqual([]);
    expect(response.body.data.balanceSummary.plan.markupRate).toBeUndefined();
  });

  it("refuses a team admin when billing is disabled", async () => {
    vi.stubEnv("BILLING_ENABLED", "false");

    const response = await request("GET", `/teams/${team._id}/billing`, {
      cookie: adminCookie,
    });
    expect(response.status).toBe(403);
  });

  it("returns plans and markup to super admins", async () => {
    const response = await request("GET", `/teams/${team._id}/billing`, {
      cookie: superAdminCookie,
    });

    expect(response.body.data.billingPlans).toHaveLength(1);
    expect(response.body.data.balanceSummary.plan.markupRate).toBe(1.5);
  });

  it("refuses users outside the team", async () => {
    const other = await UserService.create({ username: "other", teams: [] });
    const response = await request("GET", `/teams/${team._id}/billing`, {
      cookie: await loginUser(other._id),
    });
    expect(response.status).toBe(403);
  });

  it("returns 404 for a team that does not exist", async () => {
    const response = await request(
      "GET",
      `/teams/${new Types.ObjectId().toString()}/billing`,
      { cookie: superAdminCookie },
    );
    expect(response.status).toBe(404);
  });
});

describe("team billing changes", () => {
  it("lets super admins add credits", async () => {
    const response = await request(
      "POST",
      `/teams/${team._id}/billing/credits`,
      {
        cookie: superAdminCookie,
        body: { amount: 10, note: " Grant ", idempotencyKey: "admin-credit:1" },
      },
    );

    expect(response.status).toBe(200);
    const ledger = await BillingLedgerEntryService.findByTeam(team._id);
    expect(ledger).toHaveLength(1);
    expect(ledger[0].amount).toBe(10);
    expect(ledger[0].metadata).toMatchObject({ note: "Grant" });
  });

  it("refuses credits from anyone else", async () => {
    const response = await request(
      "POST",
      `/teams/${team._id}/billing/credits`,
      {
        cookie: adminCookie,
        body: { amount: 10, idempotencyKey: "admin-credit:1" },
      },
    );
    expect(response.status).toBe(403);
  });

  it("rejects credits that are not whole dollars", async () => {
    const response = await request(
      "POST",
      `/teams/${team._id}/billing/credits`,
      {
        cookie: superAdminCookie,
        body: { amount: 10.5, idempotencyKey: "admin-credit:1" },
      },
    );

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe(
      "Amount must be a whole dollar value",
    );
  });

  it("lets a team admin set a team member as the billing user", async () => {
    const member = await UserService.create({
      username: "member",
      teams: [{ team: team._id, role: "MEMBER" }],
    });

    const response = await request(
      "POST",
      `/teams/${team._id}/billing/billing-user`,
      { cookie: adminCookie, body: { userId: member._id } },
    );

    expect(response.status).toBe(200);
    expect((await TeamService.findById(team._id))?.billingUser).toBe(
      member._id,
    );
  });

  it("refuses a billing user who is not in the team", async () => {
    const outsider = await UserService.create({
      username: "outsider",
      teams: [],
    });

    const response = await request(
      "POST",
      `/teams/${team._id}/billing/billing-user`,
      { cookie: adminCookie, body: { userId: outsider._id } },
    );

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe(
      "User is not a member of this team",
    );
  });

  it("lets super admins assign a plan", async () => {
    const plan = await BillingPlanService.create({
      name: "Pro",
      markupRate: 1.2,
      isDefault: false,
    });

    const response = await request("POST", `/teams/${team._id}/billing/plan`, {
      cookie: superAdminCookie,
      body: { planId: plan._id },
    });

    expect(response.status).toBe(200);
    expect(String(response.body.data.plan)).toBe(plan._id);
  });

  it("returns 404 for a plan that does not exist", async () => {
    const response = await request("POST", `/teams/${team._id}/billing/plan`, {
      cookie: superAdminCookie,
      body: { planId: new Types.ObjectId().toString() },
    });
    expect(response.status).toBe(404);
  });

  it("starts a Stripe checkout for a team admin", async () => {
    vi.stubEnv("BILLING_ENABLED", "true");
    vi.mocked(StripeService.ensureCustomer).mockResolvedValue("cus_1");
    vi.mocked(StripeService.createCheckoutSession).mockResolvedValue({
      url: "https://checkout.stripe.com/c/1",
    } as never);

    const response = await request(
      "POST",
      `/teams/${team._id}/billing/top-ups`,
      {
        cookie: adminCookie,
        body: { amount: 50 },
      },
    );

    expect(response.body.data.checkoutUrl).toBe(
      "https://checkout.stripe.com/c/1",
    );
    expect(StripeService.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        amount: 50,
        successUrl: expect.stringMatching(
          new RegExp(
            `^http://127\\.0\\.0\\.1:\\d+/teams/${team._id}/billing\\?topup=success$`,
          ),
        ),
        metadata: { teamId: team._id, userId: admin._id },
      }),
    );
  });

  it("refuses a top-up when billing is disabled", async () => {
    vi.stubEnv("BILLING_ENABLED", "false");

    const response = await request(
      "POST",
      `/teams/${team._id}/billing/top-ups`,
      {
        cookie: adminCookie,
        body: { amount: 50 },
      },
    );

    expect(response.status).toBe(400);
    expect(StripeService.createCheckoutSession).not.toHaveBeenCalled();
  });

  it("rejects a top-up outside the allowed range", async () => {
    vi.stubEnv("BILLING_ENABLED", "true");

    const response = await request(
      "POST",
      `/teams/${team._id}/billing/top-ups`,
      {
        cookie: adminCookie,
        body: { amount: 20000 },
      },
    );

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe("Invalid amount");
  });

  it("returns 404 for changes to a team that does not exist", async () => {
    const response = await request(
      "POST",
      `/teams/${new Types.ObjectId().toString()}/billing/credits`,
      {
        cookie: superAdminCookie,
        body: { amount: 10, idempotencyKey: "admin-credit:1" },
      },
    );
    expect(response.status).toBe(404);
  });
});

describe("team billing permissions and validation", () => {
  async function createMember(username: string) {
    const member = await UserService.create({
      username,
      teams: [{ team: team._id, role: "MEMBER" }],
    });
    return { member, cookie: await loginUser(member._id) };
  }

  it("refuses credits from the team's billing user", async () => {
    await TeamService.updateById(team._id, { billingUser: admin._id });

    const response = await request(
      "POST",
      `/teams/${team._id}/billing/credits`,
      {
        cookie: adminCookie,
        body: { amount: 50, idempotencyKey: "admin-credit:1" },
      },
    );

    expect(response.status).toBe(403);
  });

  it("rejects credits without a number amount or a request key", async () => {
    for (const body of [
      { amount: "not-a-number", idempotencyKey: "admin-credit:1" },
      { amount: null, idempotencyKey: "admin-credit:1" },
      { amount: 50 },
    ]) {
      const response = await request(
        "POST",
        `/teams/${team._id}/billing/credits`,
        { cookie: superAdminCookie, body },
      );
      expect(response.status).toBe(400);
    }
  });

  it("rejects a blank request key", async () => {
    const response = await request(
      "POST",
      `/teams/${team._id}/billing/credits`,
      {
        cookie: superAdminCookie,
        body: { amount: 50, idempotencyKey: "  " },
      },
    );

    expect(response.status).toBe(400);
    expect(response.body.error.message).toBe("Missing credit request key");
  });

  it("refuses to let a non-admin member set the billing user", async () => {
    const { member, cookie } = await createMember("member");

    const response = await request(
      "POST",
      `/teams/${team._id}/billing/billing-user`,
      { cookie, body: { userId: member._id } },
    );

    expect(response.status).toBe(403);
  });

  it("refuses plan changes from anyone but super admins", async () => {
    const plan = await BillingPlanService.create({
      name: "Pro",
      markupRate: 1.2,
      isDefault: false,
    });

    const response = await request("POST", `/teams/${team._id}/billing/plan`, {
      cookie: adminCookie,
      body: { planId: plan._id },
    });

    expect(response.status).toBe(403);
  });

  it("schedules a change to an existing plan for next month", async () => {
    const standard = await BillingPlanService.create({
      name: "Standard",
      markupRate: 1.5,
      isDefault: true,
    });
    const premium = await BillingPlanService.create({
      name: "Premium",
      markupRate: 2,
      isDefault: false,
    });
    await TeamBillingPlanService.assignPlan(team._id, standard._id);

    await request("POST", `/teams/${team._id}/billing/plan`, {
      cookie: superAdminCookie,
      body: { planId: premium._id },
    });

    const current = await TeamBillingPlanService.findByTeam(team._id);
    expect(current?.plan).toBe(standard._id);
    const pending = await TeamBillingPlanService.getPendingPlanChange(team._id);
    expect(pending?.plan.name).toBe("Premium");
  });

  it("lets the billing user start a top-up", async () => {
    vi.stubEnv("BILLING_ENABLED", "true");
    vi.mocked(StripeService.ensureCustomer).mockResolvedValue("cus_1");
    vi.mocked(StripeService.createCheckoutSession).mockResolvedValue({
      url: "https://checkout.stripe.com/c/1",
    } as never);
    const { member, cookie } = await createMember("billing");
    await TeamService.updateById(team._id, { billingUser: member._id });

    const response = await request(
      "POST",
      `/teams/${team._id}/billing/top-ups`,
      { cookie, body: { amount: 50 } },
    );

    expect(response.body.data.checkoutUrl).toBe(
      "https://checkout.stripe.com/c/1",
    );
    expect(StripeService.ensureCustomer).toHaveBeenCalledWith(
      expect.objectContaining({ _id: team._id }),
    );
    expect(StripeService.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: "cus_1",
        metadata: { teamId: team._id, userId: member._id },
      }),
    );
  });

  it("refuses top-ups from regular members and outsiders", async () => {
    vi.stubEnv("BILLING_ENABLED", "true");
    const { cookie: memberCookie } = await createMember("member");
    const outsider = await UserService.create({
      username: "outsider",
      teams: [],
    });

    for (const cookie of [memberCookie, await loginUser(outsider._id)]) {
      const response = await request(
        "POST",
        `/teams/${team._id}/billing/top-ups`,
        { cookie, body: { amount: 50 } },
      );
      expect(response.status).toBe(403);
    }
    expect(StripeService.createCheckoutSession).not.toHaveBeenCalled();
  });
});
