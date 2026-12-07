import { isValidObjectId } from "mongoose";
import buildQueryFromParams from "~/modules/app/helpers/buildQueryFromParams";
import ProjectAuthorization from "~/modules/projects/authorization";
import { ProjectService } from "~/modules/projects/project";
import type { ControllerContext } from "../api/api.types";
import createSessionsFromFiles from "./services/createSessionsFromFiles.server";
import tagSessions from "./services/tagSessions.server";
import { SessionService } from "./session";
import type {
  GetSessionsInput,
  TagProjectSessionsInput,
} from "./sessions.types";

async function getProject(
  projectId: string,
  { user }: ControllerContext,
  permission: "canView" | "canUpdate",
) {
  if (!user) {
    throw { statusCode: 401, message: "Authentication required" };
  }

  const project = isValidObjectId(projectId)
    ? await ProjectService.findById(projectId)
    : null;
  if (!project) {
    throw { statusCode: 404, message: "Project not found" };
  }

  if (!ProjectAuthorization[permission](user, project)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  return project;
}

export async function getSessions(
  {
    projectId,
    currentPage = 1,
    searchValue,
    sort = "name",
    tags,
  }: GetSessionsInput,
  context: ControllerContext,
) {
  await getProject(projectId, context, "canView");

  const query = buildQueryFromParams({
    match: tags
      ? { project: projectId, tags: { $in: tags } }
      : { project: projectId },
    queryParams: { currentPage, searchValue, sort },
    searchableFields: ["name"],
    sortableFields: ["name", "createdAt"],
  });

  const { data, count, totalPages } = await SessionService.paginate(query);
  return { data, count, currentPage, totalPages };
}

export async function getConvertedSessions(
  { projectId }: { projectId: string },
  context: ControllerContext,
) {
  await getProject(projectId, context, "canView");

  const match = { project: projectId, hasConverted: true };
  const [data, count] = await Promise.all([
    SessionService.find({ match }),
    SessionService.count(match),
  ]);
  return { data, count };
}

export async function tagProjectSessions(
  { projectId, sessions, tags }: TagProjectSessionsInput,
  context: ControllerContext,
) {
  const project = await getProject(projectId, context, "canView");

  const result = await tagSessions({
    projectId,
    teamId: project.team as string,
    sessions,
    tags,
  });
  if (!result.success) {
    throw {
      statusCode: 400,
      message: Object.values(result.errors)[0],
    };
  }

  return { data: { success: true } };
}

export async function reRunProjectSessions(
  { projectId }: { projectId: string },
  context: ControllerContext,
) {
  await getProject(projectId, context, "canUpdate");

  await createSessionsFromFiles({
    projectId,
    shouldCreateSessionModels: false,
  });
  await ProjectService.updateById(projectId, { isConvertingFiles: true });

  return { data: { success: true } };
}
