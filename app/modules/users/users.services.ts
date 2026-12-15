import { isValidObjectId } from "mongoose";
import buildQueryFromParams from "~/modules/app/helpers/buildQueryFromParams";
import TeamAuthorization from "~/modules/teams/authorization";
import { TeamService } from "~/modules/teams/team";
import type { ControllerContext } from "../api/api.types";
import UserManagementAuthorization from "./authorization";
import { UserService } from "./user";
import type {
  ChangeSuperAdminInput,
  GetUsersForTeamInput,
  GetUsersInput,
  UpdateUserInput,
  UserWithTeamNames,
} from "./users.types";

function requireUser({ user }: ControllerContext) {
  if (!user) {
    throw { statusCode: 401, message: "Authentication required" };
  }
  return user;
}

async function getUser(userId: string) {
  const user = isValidObjectId(userId)
    ? await UserService.findById(userId)
    : null;
  if (!user) {
    throw { statusCode: 404, message: "User not found" };
  }
  return user;
}

export async function getUsers(
  { currentPage = 1, searchValue, sort = "username" }: GetUsersInput,
  _context: ControllerContext,
) {
  const query = buildQueryFromParams({
    match: {},
    queryParams: { currentPage, searchValue, sort },
    searchableFields: ["username", "email", "name", "institution"],
    sortableFields: ["username", "name", "createdAt"],
  });

  const { data, count, totalPages } = await UserService.paginate(query);

  const teamIds = [
    ...new Set(data.flatMap((user) => user.teams.map(({ team }) => team))),
  ];
  const teams = await TeamService.find({ match: { _id: { $in: teamIds } } });
  const teamNames = new Map(teams.map((team) => [team._id, team.name]));

  const users: UserWithTeamNames[] = data.map((user) => ({
    ...user,
    teams: user.teams.map((userTeam) => ({
      ...userTeam,
      name: teamNames.get(userTeam.team) ?? null,
    })),
  }));

  return { data: users, count, currentPage, totalPages };
}

export async function updateUser(
  { userId, name, email }: UpdateUserInput,
  _context: ControllerContext,
) {
  if (!email) {
    throw { statusCode: 400, code: "email", message: "Email is required" };
  }

  await getUser(userId);

  const existingByEmail = await UserService.findOne({
    email,
    _id: { $ne: userId },
  });
  if (existingByEmail) {
    throw {
      statusCode: 400,
      code: "email",
      message: "Email is already in use",
    };
  }

  const user = await UserService.updateById(userId, { name, email });

  return { data: user };
}

export async function assignSuperAdmin(
  { userId, reason }: ChangeSuperAdminInput,
  context: ControllerContext,
) {
  const performer = requireUser(context);
  const target = await getUser(userId);

  if (
    !UserManagementAuthorization.canAssignSuperAdminToUser({
      target,
      performer,
    })
  ) {
    throw { statusCode: 400, message: "Cannot perform this action" };
  }

  await UserService.assignSuperAdminRole({
    targetUser: target,
    performedByUser: performer,
    reason,
  });

  return { data: { success: true } };
}

export async function revokeSuperAdmin(
  { userId, reason }: ChangeSuperAdminInput,
  context: ControllerContext,
) {
  const performer = requireUser(context);
  const target = await getUser(userId);

  if (
    !UserManagementAuthorization.canRevokeSuperAdminFromUser({
      target,
      performer,
    })
  ) {
    throw { statusCode: 400, message: "Cannot perform this action" };
  }

  await UserService.revokeSuperAdminRole({
    targetUser: target,
    performedByUser: performer,
    reason,
  });

  return { data: { success: true } };
}

export async function getAvailableTeamUsers(
  { teamId, currentPage = 1, searchValue }: GetUsersForTeamInput,
  context: ControllerContext,
) {
  const user = requireUser(context);
  if (!TeamAuthorization.Users.canView(user, teamId)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  const query = buildQueryFromParams({
    match: { "teams.team": { $ne: teamId }, isRegistered: true },
    queryParams: { currentPage, searchValue, sort: "username" },
    searchableFields: ["name", "username", "email"],
    sortableFields: ["username"],
  });

  const { data, count, totalPages } = await UserService.paginate(query);
  return { data, count, currentPage, totalPages };
}

export async function getTeamMembers(
  { teamId, currentPage = 1, searchValue }: GetUsersForTeamInput,
  context: ControllerContext,
) {
  const user = requireUser(context);
  if (!TeamAuthorization.canView(user, teamId)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  const query = buildQueryFromParams({
    match: { "teams.team": teamId, isRegistered: true },
    queryParams: { currentPage, searchValue, sort: "username" },
    searchableFields: ["username", "email"],
    sortableFields: ["username"],
  });

  const { data, count, totalPages } = await UserService.paginate(query);
  return { data, count, currentPage, totalPages };
}
