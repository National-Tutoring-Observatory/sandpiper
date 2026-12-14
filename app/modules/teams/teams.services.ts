import map from "lodash/map";
import { isValidObjectId } from "mongoose";
import buildQueryFromParams from "~/modules/app/helpers/buildQueryFromParams";
import { userIsSuperAdmin } from "~/modules/authorization/helpers/superAdmin";
import { TeamBillingService } from "~/modules/billing/teamBilling";
import type { ControllerContext } from "../api/api.types";
import TeamAuthorization from "./authorization";
import { serializeActiveTeamCookie } from "./helpers/activeTeamCookie";
import { TeamService } from "./team";
import type {
  GetAvailableTeamsInput,
  GetTeamsInput,
  TeamIdInput,
  UpdateTeamInput,
} from "./teams.types";

function requireUser({ user }: ControllerContext) {
  if (!user) {
    throw { statusCode: 401, message: "Authentication required" };
  }
  return user;
}

export async function getTeams(
  { currentPage = 1, searchValue, sort = "name" }: GetTeamsInput,
  context: ControllerContext,
) {
  const user = requireUser(context);
  if (!userIsSuperAdmin(user)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  const query = buildQueryFromParams({
    match: {},
    queryParams: { currentPage, searchValue, sort },
    searchableFields: ["name"],
    sortableFields: ["name", "createdAt"],
  });

  const { data, count, totalPages } = await TeamService.paginate(query);
  const teams = await Promise.all(
    data.map(async (team) => ({
      ...team,
      balance: await TeamBillingService.getBalance(team._id),
    })),
  );

  return { data: teams, count, currentPage, totalPages };
}

export async function createTeam(
  { name }: { name: string },
  context: ControllerContext,
) {
  const user = requireUser(context);
  if (!TeamAuthorization.canCreate(user)) {
    throw { statusCode: 403, message: "Insufficient permissions." };
  }

  const team = await TeamService.createForUser(name, user._id);
  await TeamBillingService.setupTeamBilling(team._id);

  context.res.append("Set-Cookie", serializeActiveTeamCookie(team._id));

  return { data: team };
}

export async function getTeam(
  { teamId }: TeamIdInput,
  context: ControllerContext,
) {
  const user = requireUser(context);
  if (!TeamAuthorization.canView(user, teamId)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  const team = isValidObjectId(teamId)
    ? await TeamService.findById(teamId)
    : null;
  if (!team) {
    throw { statusCode: 404, message: "Team not found" };
  }

  return { data: team };
}

export async function updateTeam(
  { teamId, name }: UpdateTeamInput,
  context: ControllerContext,
) {
  const user = requireUser(context);
  if (!TeamAuthorization.canUpdate(user, teamId)) {
    throw {
      statusCode: 403,
      message: "Insufficient permissions. Only team admins can update teams.",
    };
  }

  const team = isValidObjectId(teamId)
    ? await TeamService.updateById(teamId, { name })
    : null;
  if (!team) {
    throw { statusCode: 404, message: "Team not found" };
  }

  return { data: team };
}

export async function getAvailableTeams(
  { include }: GetAvailableTeamsInput,
  context: ControllerContext,
) {
  const user = requireUser(context);
  const teamIds = new Set<string>(map(user.teams, "team"));

  if (include && userIsSuperAdmin(user)) {
    teamIds.add(include);
  }

  const teams = await TeamService.find({
    match: { _id: { $in: [...teamIds] } },
  });

  return { data: teams };
}
