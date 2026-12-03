import { json2csv } from "json-2-csv";
import { isValidObjectId } from "mongoose";
import buildQueryFromParams from "~/modules/app/helpers/buildQueryFromParams";
import { userIsSuperAdmin } from "~/modules/authorization/helpers/superAdmin";
import { findModelByCode } from "~/modules/llm/modelRegistry";
import ProjectAuthorization from "~/modules/projects/authorization";
import { ProjectService } from "~/modules/projects/project";
import TeamAuthorization from "~/modules/teams/authorization";
import { TeamService } from "~/modules/teams/team";
import { UserService } from "~/modules/users/user";
import type { ControllerContext } from "../api/api.types";
import BillingAuthorization from "./authorization";
import type {
  ActiveTeamsInput,
  AddTeamCreditsInput,
  AssignTeamBillingPlanInput,
  CostEstimateInput,
  SetTeamBillingUserInput,
  SpendOverviewInput,
  StartTeamTopUpInput,
  TeamBillingInput,
} from "./billing.types";
import {
  BillingLedgerEntryModel,
  BillingLedgerEntryService,
} from "./billingLedgerEntry";
import { BillingPlanService } from "./billingPlan";
import type { SpendPeriod } from "./components/spendOverview";
import { isUserInitiatedSource } from "./helpers/costCategories";
import isBillingEnabled from "./helpers/isBillingEnabled.server";
import { groupCostsBySource } from "./helpers/sourceLabels";
import addCredits from "./services/addCredits.server";
import getAdminSpendOverview from "./services/getAdminSpendOverview.server";
import getBillingReportingSummary from "./services/getBillingReportingSummary.server";
import getBillingSpendAnalytics from "./services/getBillingSpendAnalytics.server";
import { StripeService } from "./stripe";
import { TeamBillingService } from "./teamBilling";
import { TeamBillingBalanceService } from "./teamBillingBalance";
import { TeamBillingPlanService } from "./teamBillingPlan";

function getUser({ user }: ControllerContext) {
  if (!user) {
    throw { statusCode: 401, message: "Authentication required" };
  }
  return user;
}

function getSuperAdmin(context: ControllerContext) {
  const user = getUser(context);
  if (!userIsSuperAdmin(user)) {
    throw { statusCode: 403, message: "Super admin required" };
  }
  return user;
}

async function getTeam(teamId: string) {
  const team = isValidObjectId(teamId)
    ? await TeamService.findById(teamId)
    : null;
  if (!team) {
    throw { statusCode: 404, message: "Team not found" };
  }
  return team;
}

function getPeriodStart(period: SpendPeriod): Date {
  const days = { "7d": 7, "30d": 30, "3m": 90 }[period];
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

const sanitizeCsvValue = (value: string) =>
  /^[=+\-@]/.test(value) ? `\t${value}` : value;

function buildActiveTeamsQuery({
  currentPage = 1,
  sort = "-totalBilledCosts",
  minSpend = 5,
}: ActiveTeamsInput) {
  return buildQueryFromParams({
    match: minSpend > 0 ? { totalBilledCosts: { $gt: minSpend } } : {},
    queryParams: { currentPage, sort },
    searchableFields: [],
    sortableFields: ["totalBilledCosts"],
  });
}

function getToday() {
  return new Date().toISOString().split("T")[0];
}

export async function getCostEstimate(
  {
    projectId,
    sessionIds,
    definitions,
    shouldRunVerification,
  }: CostEstimateInput,
  context: ControllerContext,
) {
  const user = getUser(context);

  const project = isValidObjectId(projectId)
    ? await ProjectService.findById(projectId)
    : null;
  if (!project) {
    throw { statusCode: 404, message: "Project not found" };
  }
  if (!ProjectAuthorization.canView(user, project)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  const teamId =
    typeof project.team === "string" ? project.team : project.team._id;

  const [estimate, balance] = await Promise.all([
    TeamBillingService.estimateCost({
      teamId,
      projectId,
      sessionIds,
      definitions,
      shouldRunVerification: !!shouldRunVerification,
    }),
    TeamBillingService.getBalance(teamId),
  ]);

  return {
    data: {
      estimatedCost: estimate.estimatedCost,
      estimatedTimeSeconds: estimate.estimatedTimeSeconds,
      balance,
    },
  };
}

export async function handleStripeWebhook(
  rawBody: unknown,
  signature: string | undefined,
) {
  if (!signature) {
    throw { statusCode: 400, message: "Missing signature" };
  }

  let event;
  try {
    event = StripeService.constructWebhookEvent(
      typeof rawBody === "string" ? rawBody : "",
      signature,
    );
  } catch {
    throw { statusCode: 400, message: "Invalid signature" };
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object;
    const { teamId, userId } = session.metadata ?? {};
    const amountTotal = session.amount_total;

    if (
      teamId &&
      userId &&
      typeof amountTotal === "number" &&
      session.payment_status === "paid"
    ) {
      const alreadyProcessed =
        await BillingLedgerEntryService.findCreditByStripeSession(session.id);
      if (!alreadyProcessed) {
        try {
          await TeamBillingService.applyStripeTopUp({
            teamId,
            amount: amountTotal / 100,
            userId,
            stripeSessionId: session.id,
            paymentStatus: session.payment_status,
          });
        } catch (err: unknown) {
          // 11000 is MongoDB's duplicate key error — means another concurrent
          // request already inserted this session, safe to ignore
          if ((err as { code?: number }).code !== 11000) throw err;
        }
      }
    }
  }

  return { data: { received: true } };
}

export async function getSpendOverview(
  { period = "30d" }: SpendOverviewInput,
  context: ControllerContext,
) {
  getSuperAdmin(context);
  return { data: await getAdminSpendOverview(getPeriodStart(period)) };
}

export async function exportSpendOverview(
  { period = "30d" }: SpendOverviewInput,
  context: ControllerContext,
) {
  getSuperAdmin(context);

  const entries = await BillingLedgerEntryModel.find({
    direction: "debit",
    createdAt: { $gte: getPeriodStart(period) },
  })
    .sort({ createdAt: -1 })
    .lean();

  const teamIds = [...new Set(entries.map((e) => String(e.team)))];
  const userIds = [
    ...new Set(entries.filter((e) => e.user).map((e) => String(e.user))),
  ];

  const [teams, users] = await Promise.all([
    TeamService.find({ match: { _id: { $in: teamIds } } }),
    userIds.length > 0
      ? UserService.find({ match: { _id: { $in: userIds } } })
      : Promise.resolve([]),
  ]);

  const teamMap = new Map(teams.map((t) => [t._id, t.name]));
  const userMap = new Map(users.map((u) => [u._id, u.name || u.username]));

  const rows = entries.map((entry) => {
    const teamId = String(entry.team);
    const userName = entry.user ? userMap.get(String(entry.user)) : null;

    return {
      Date: new Date(entry.createdAt).toISOString(),
      Team: sanitizeCsvValue(teamMap.get(teamId) || teamId),
      User: sanitizeCsvValue(userName || "--"),
      Source: String(entry.source),
      Category: isUserInitiatedSource(String(entry.source))
        ? "User-initiated"
        : "System",
      Model: String(entry.model || "--"),
      "Input Tokens": entry.inputTokens ?? 0,
      "Output Tokens": entry.outputTokens ?? 0,
      "Raw Cost": (entry.rawAmount ?? 0).toFixed(4),
      "Billed Amount": (entry.amount ?? 0).toFixed(4),
      "Markup Rate": entry.markupRateApplied ?? "--",
    };
  });

  return {
    data: {
      csv: json2csv(rows),
      filename: `billing-ledger-${period}-${getToday()}.csv`,
    },
  };
}

export async function getActiveTeams(
  input: ActiveTeamsInput,
  context: ControllerContext,
) {
  getSuperAdmin(context);
  const { currentPage = 1 } = input;
  const { data, count, totalPages } =
    await TeamBillingService.paginateActiveTeams(buildActiveTeamsQuery(input));
  return { data, count, currentPage, totalPages };
}

export async function exportActiveTeams(
  input: Omit<ActiveTeamsInput, "currentPage">,
  context: ControllerContext,
) {
  getSuperAdmin(context);

  const query = buildActiveTeamsQuery(input);
  const count = await TeamBillingBalanceService.count({
    totalBilledCosts: { $gt: 0 },
    ...query.match,
  });
  const { data } = await TeamBillingService.paginateActiveTeams(
    { ...query, page: 1 },
    count || 1,
  );

  return {
    data: {
      csv: TeamBillingService.activeTeamsToCSV(data),
      filename: `active-teams-${getToday()}.csv`,
    },
  };
}

export async function getTeamBilling(
  {
    teamId,
    creditsCurrentPage = 1,
    creditsSearchValue = "",
    creditsSort = "-createdAt",
    userCostsCurrentPage = 1,
    userCostsSort = "-totalBilledCosts",
    spendGranularity = "month",
  }: TeamBillingInput,
  context: ControllerContext,
) {
  const user = getUser(context);
  if (!TeamAuthorization.canView(user, teamId)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  const team = await getTeam(teamId);
  const billingEnabled = isBillingEnabled();
  if (!BillingAuthorization.canViewBilling(user, team, billingEnabled)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  const creditsQuery = buildQueryFromParams({
    match: { team: teamId },
    queryParams: {
      currentPage: creditsCurrentPage,
      searchValue: creditsSearchValue,
      sort: creditsSort,
    },
    searchableFields: ["metadata.note"],
    sortableFields: ["createdAt", "amount"],
  });

  const userCostsQuery = buildQueryFromParams({
    match: {},
    queryParams: { currentPage: userCostsCurrentPage, sort: userCostsSort },
    searchableFields: [],
    sortableFields: ["totalBilledCosts", "runCosts", "nonRunCosts"],
  });

  const canAssignPlan = BillingAuthorization.canAssignPlan(user);

  const [
    billingReportingSummary,
    credits,
    billingUserInfo,
    billingPlans,
    pendingPlanChange,
    userCosts,
  ] = await Promise.all([
    getBillingReportingSummary(teamId),
    BillingLedgerEntryService.paginate({
      match: { ...creditsQuery.match, direction: "credit" },
      sort: creditsQuery.sort,
      page: creditsQuery.page,
      pageSize: 20,
    }),
    team.billingUser
      ? UserService.findById(team.billingUser).then((u) =>
          u ? { _id: u._id, username: u.username } : null,
        )
      : Promise.resolve(null),
    canAssignPlan ? BillingPlanService.find() : Promise.resolve([]),
    TeamBillingPlanService.getPendingPlanChange(teamId),
    TeamBillingService.paginateUserCosts(teamId, userCostsQuery),
  ]);

  const { balanceSummary, closedPeriods } = billingReportingSummary;

  const teamBilling = {
    team,
    balanceSummary,
    credits,
    billingUserInfo,
    billingPlans,
    pendingPlanChange,
    closedPeriods,
    spendAnalytics: { byModel: [], bySource: [], overTime: [] },
    isBillingEnabled: billingEnabled,
    userCosts,
  };

  if (!balanceSummary) {
    return { data: teamBilling };
  }

  if (!canAssignPlan) {
    delete balanceSummary.plan.markupRate;
    delete balanceSummary.costs;
    for (const period of closedPeriods) {
      delete period.rawCost;
    }
  }

  const { byModel, bySource, overTime } = await getBillingSpendAnalytics(
    teamId,
    spendGranularity,
  );

  return {
    data: {
      ...teamBilling,
      spendAnalytics: {
        byModel: byModel.map((c) => ({
          ...c,
          modelName:
            findModelByCode(c.model, { includeDeprecated: true })?.name ??
            c.model,
        })),
        bySource: groupCostsBySource(bySource),
        overTime,
      },
    },
  };
}

export async function addTeamCredits(
  { teamId, amount, note, idempotencyKey }: AddTeamCreditsInput,
  context: ControllerContext,
) {
  const user = getUser(context);
  await getTeam(teamId);

  if (!BillingAuthorization.canAddCredits(user)) {
    throw {
      statusCode: 403,
      message: "You do not have permission to add credits",
    };
  }
  if (!Number.isInteger(amount)) {
    throw { statusCode: 400, message: "Amount must be a whole dollar value" };
  }
  if (!idempotencyKey.trim()) {
    throw { statusCode: 400, message: "Missing credit request key" };
  }

  const result = await addCredits({
    teamId,
    amount,
    addedBy: user._id,
    note: note?.trim() || "Added by System Admin",
    idempotencyKey,
  });
  if (!result.success) {
    throw { statusCode: 400, message: result.error };
  }

  return { data: { amount } };
}

export async function setTeamBillingUser(
  { teamId, userId }: SetTeamBillingUserInput,
  context: ControllerContext,
) {
  const user = getUser(context);
  await getTeam(teamId);

  if (!BillingAuthorization.canSetBillingUser(user, teamId)) {
    throw {
      statusCode: 403,
      message: "You do not have permission to set the billing user",
    };
  }
  if (!isValidObjectId(userId)) {
    throw { statusCode: 400, message: "Invalid user ID" };
  }

  const member = await UserService.findOne({
    _id: userId,
    "teams.team": teamId,
  });
  if (!member) {
    throw { statusCode: 400, message: "User is not a member of this team" };
  }

  await TeamService.updateById(teamId, { billingUser: member._id });
  return { data: { billingUser: member._id } };
}

export async function assignTeamBillingPlan(
  { teamId, planId }: AssignTeamBillingPlanInput,
  context: ControllerContext,
) {
  const user = getUser(context);
  await getTeam(teamId);

  if (!BillingAuthorization.canAssignPlan(user)) {
    throw {
      statusCode: 403,
      message: "Only super admins can assign billing plans",
    };
  }
  if (!planId) {
    throw { statusCode: 400, message: "Plan ID is required" };
  }

  const plan = isValidObjectId(planId)
    ? await BillingPlanService.findById(planId)
    : null;
  if (!plan) {
    throw { statusCode: 404, message: "Billing plan not found" };
  }

  return { data: await TeamBillingPlanService.assignPlan(teamId, plan._id) };
}

export async function startTeamTopUp(
  { teamId, amount }: StartTeamTopUpInput,
  context: ControllerContext,
) {
  const user = getUser(context);
  const team = await getTeam(teamId);

  if (!BillingAuthorization.canTopUp(user, team)) {
    throw {
      statusCode: 403,
      message: "You do not have permission to top up credits",
    };
  }
  if (!isBillingEnabled()) {
    throw { statusCode: 400, message: "Billing is not enabled" };
  }
  if (!Number.isInteger(amount) || amount < 1 || amount > 10000) {
    throw { statusCode: 400, message: "Invalid amount" };
  }

  const { req } = context;
  const baseUrl = `${req.protocol}://${req.get("host")}`;

  let session;
  try {
    const customerId = await StripeService.ensureCustomer(team);
    session = await StripeService.createCheckoutSession({
      customerId,
      amount,
      successUrl: `${baseUrl}/teams/${teamId}/billing?topup=success`,
      cancelUrl: `${baseUrl}/teams/${teamId}/billing`,
      metadata: { teamId, userId: user._id.toString() },
    });
  } catch {
    throw { statusCode: 500, message: "Failed to initiate checkout" };
  }

  if (!session.url) {
    throw { statusCode: 500, message: "Failed to create checkout session" };
  }

  return { data: { checkoutUrl: session.url } };
}
