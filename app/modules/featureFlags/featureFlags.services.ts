import { isValidObjectId } from "mongoose";
import buildQueryFromParams from "~/modules/app/helpers/buildQueryFromParams";
import SystemAdminAuthorization from "~/modules/authorization/systemAdminAuthorization";
import getQueue from "~/modules/queues/helpers/getQueue";
import { UserService } from "~/modules/users/user";
import type { ControllerContext } from "../api/api.types";
import { FeatureFlagService } from "./featureFlag";
import type {
  AddFeatureFlagUsersInput,
  CreateFeatureFlagInput,
  FeatureFlagIdInput,
  GetAvailableFeatureFlagUsersInput,
  RemoveFeatureFlagUserInput,
} from "./featureFlags.types";

function checkCanManage({ user }: ControllerContext) {
  if (!user) {
    throw { statusCode: 401, message: "Authentication required" };
  }
  if (!SystemAdminAuthorization.FeatureFlags.canManage(user)) {
    throw { statusCode: 403, message: "Access denied" };
  }
}

async function getFeatureFlag(
  { featureFlagId }: FeatureFlagIdInput,
  context: ControllerContext,
) {
  checkCanManage(context);
  const featureFlag = isValidObjectId(featureFlagId)
    ? await FeatureFlagService.findById(featureFlagId)
    : null;
  if (!featureFlag) {
    throw { statusCode: 404, message: "Feature flag not found" };
  }
  return featureFlag;
}

export async function getFeatureFlags(context: ControllerContext) {
  checkCanManage(context);
  return { data: await FeatureFlagService.find({}) };
}

export async function createFeatureFlag(
  { name }: CreateFeatureFlagInput,
  context: ControllerContext,
) {
  checkCanManage(context);
  if (!name.trim()) {
    throw {
      statusCode: 400,
      message: "Feature flag name is required and must be a string",
    };
  }
  return { data: await FeatureFlagService.create({ name: name.trim() }) };
}

export async function getFeatureFlagById(
  input: FeatureFlagIdInput,
  context: ControllerContext,
) {
  return { data: await getFeatureFlag(input, context) };
}

export async function deleteFeatureFlag(
  input: FeatureFlagIdInput,
  context: ControllerContext,
) {
  const featureFlag = await getFeatureFlag(input, context);

  await FeatureFlagService.deleteById(featureFlag._id);
  await getQueue("general").add(
    "REMOVE_FEATURE_FLAG",
    { featureFlagName: featureFlag.name, featureFlagId: featureFlag._id },
    { attempts: 3, backoff: { type: "exponential", delay: 1000 } },
  );

  return { data: featureFlag };
}

export async function getFeatureFlagUsers(
  input: FeatureFlagIdInput,
  context: ControllerContext,
) {
  const featureFlag = await getFeatureFlag(input, context);
  const users = await UserService.find({
    match: { featureFlags: { $in: [featureFlag.name] } },
  });
  return { data: users };
}

export async function addFeatureFlagUsers(
  { featureFlagId, userIds }: AddFeatureFlagUsersInput,
  context: ControllerContext,
) {
  checkCanManage(context);
  if (userIds.length === 0) {
    throw { statusCode: 400, message: "No users provided" };
  }

  const featureFlag = await getFeatureFlag({ featureFlagId }, context);
  for (const userId of userIds) {
    await UserService.addFeatureFlag(userId, featureFlag.name);
  }

  return { data: { userIds } };
}

export async function removeFeatureFlagUser(
  { featureFlagId, userId }: RemoveFeatureFlagUserInput,
  context: ControllerContext,
) {
  checkCanManage(context);
  if (!isValidObjectId(userId)) {
    throw { statusCode: 400, message: "Invalid user ID" };
  }

  const featureFlag = await getFeatureFlag({ featureFlagId }, context);
  await UserService.removeFeatureFlagFromUser(userId, featureFlag.name);

  return { data: { userId } };
}

export async function getAvailableFeatureFlagUsers(
  {
    featureFlagId,
    currentPage = 1,
    searchValue,
    sort = "username",
  }: GetAvailableFeatureFlagUsersInput,
  context: ControllerContext,
) {
  const featureFlag = await getFeatureFlag({ featureFlagId }, context);

  const query = buildQueryFromParams({
    match: { featureFlags: { $ne: featureFlag.name }, isRegistered: true },
    queryParams: { currentPage, searchValue, sort },
    searchableFields: ["name", "username", "email"],
    sortableFields: ["username", "createdAt"],
  });

  const { data, count, totalPages } = await UserService.paginate(query);
  return { data, count, currentPage, totalPages };
}
