import crypto from "crypto";
import map from "lodash/map";
import { isValidObjectId } from "mongoose";
import buildQueryFromParams from "~/modules/app/helpers/buildQueryFromParams";
import { userIsSuperAdmin } from "~/modules/authorization/helpers/superAdmin";
import { TeamBillingService } from "~/modules/billing/teamBilling";
import { UserService } from "~/modules/users/user";
import type { ControllerContext } from "../api/api.types";
import TeamAuthorization from "./authorization";
import { serializeActiveTeamCookie } from "./helpers/activeTeamCookie";
import { addSuperAdminToTeam } from "./services/teamUsers.server";
import { TeamService } from "./team";
import type {
  AddTeamUsersInput,
  GetAvailableTeamsInput,
  GetTeamsInput,
  GetTeamUsersInput,
  InviteTeamUserInput,
  RequestTeamAccessInput,
  TeamIdInput,
  TeamUserInput,
  UpdateTeamInput,
  UpdateTeamUserInput,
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

function checkCanManageUsers(teamId: string, context: ControllerContext) {
  const user = requireUser(context);
  if (!TeamAuthorization.Users.canUpdate(user, teamId)) {
    throw {
      statusCode: 403,
      message: "You do not have permission to manage team users.",
    };
  }
  return user;
}

async function getTeamMember({ teamId, userId }: TeamUserInput) {
  const member = isValidObjectId(userId)
    ? await UserService.findOne({ _id: userId, "teams.team": teamId })
    : null;
  if (!member) {
    throw { statusCode: 404, message: "User is not a member of this team" };
  }
  return member;
}

export async function getTeamUsers(
  { teamId, searchValue, sort = "username" }: GetTeamUsersInput,
  context: ControllerContext,
) {
  const user = requireUser(context);
  if (!TeamAuthorization.Users.canView(user, teamId)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  const query = buildQueryFromParams({
    match: { "teams.team": teamId },
    queryParams: { searchValue, sort },
    searchableFields: ["username"],
    sortableFields: ["username", "createdAt"],
  });

  const users = await UserService.find({
    match: query.match,
    sort: query.sort,
  });
  return { data: users };
}

export async function addTeamUsers(
  { teamId, users }: AddTeamUsersInput,
  context: ControllerContext,
) {
  checkCanManageUsers(teamId, context);

  const userIds = users.map(({ userId }) => userId);
  const existingUsers = await UserService.find({
    match: { _id: { $in: userIds } },
  });
  if (existingUsers.length !== new Set(userIds).size) {
    throw { statusCode: 400, message: "User not found" };
  }

  const usersById = new Map(existingUsers.map((user) => [user._id, user]));
  for (const { userId, role } of users) {
    const user = usersById.get(userId);
    if (!user || user.teams.some((t) => t.team === teamId)) continue;
    user.teams.push({ team: teamId, role });
    await UserService.updateById(userId, { teams: user.teams });
  }

  return { data: { success: true } };
}

export async function updateTeamUser(
  { teamId, userId, role }: UpdateTeamUserInput,
  context: ControllerContext,
) {
  checkCanManageUsers(teamId, context);
  const member = await getTeamMember({ teamId, userId });

  const teams = member.teams.map((t) =>
    t.team === teamId ? { ...t, role } : t,
  );
  await UserService.updateById(userId, { teams });

  return { data: { success: true } };
}

export async function removeTeamUser(
  { teamId, userId }: TeamUserInput,
  context: ControllerContext,
) {
  checkCanManageUsers(teamId, context);
  await getTeamMember({ teamId, userId });

  await UserService.removeTeam(userId, teamId);

  return { data: { success: true } };
}

export async function requestTeamAccess(
  { teamId, reason, option }: RequestTeamAccessInput,
  context: ControllerContext,
) {
  const user = requireUser(context);
  if (!TeamAuthorization.Users.canRequestAccess(user, teamId)) {
    throw {
      statusCode: 403,
      message: "Only super admins can add super admins to teams.",
    };
  }

  const team = isValidObjectId(teamId)
    ? await TeamService.findById(teamId)
    : null;
  if (!team) {
    throw { statusCode: 404, message: "Team not found" };
  }

  await addSuperAdminToTeam({
    teamId,
    userId: user._id,
    performedByUserId: user._id,
    reason,
    option,
  });

  return { data: { success: true } };
}

export async function inviteTeamUser(
  { teamId, name = "", role }: InviteTeamUserInput,
  context: ControllerContext,
) {
  const user = requireUser(context);
  if (!TeamAuthorization.Users.canInvite(user, teamId)) {
    throw {
      statusCode: 403,
      message: "You do not have permission to invite users to this team.",
    };
  }

  const inviteId = crypto.randomBytes(21).toString("hex").slice(0, 21);

  const invitedUser = await UserService.create({
    role: "USER",
    name,
    isRegistered: false,
    inviteId,
    invitedAt: new Date(),
    teams: [{ team: teamId, role }],
    orcidId: "",
    hasOrcidSSO: false,
    githubId: 0,
    hasGithubSSO: false,
    featureFlags: [],
    registeredAt: new Date(),
  });

  return { data: invitedUser };
}
