import { isValidObjectId } from "mongoose";
import trackServerEvent from "~/modules/analytics/helpers/trackServerEvent.server";
import buildQueryFromParams from "~/modules/app/helpers/buildQueryFromParams";
import ProjectAuthorization from "~/modules/projects/authorization";
import { ProjectService } from "~/modules/projects/project";
import { TagService } from "~/modules/tags/tag";
import processUploadedFiles from "~/modules/uploads/services/processUploadedFiles.server";
import type { ControllerContext } from "../api/api.types";
import { FileService } from "./file";
import type { GetFilesInput, UploadProjectFilesInput } from "./files.types";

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

  return { user, project };
}

export async function getFiles(
  {
    projectId,
    currentPage = 1,
    searchValue,
    sort = "-createdAt",
  }: GetFilesInput,
  context: ControllerContext,
) {
  await getProject(projectId, context, "canView");

  const query = buildQueryFromParams({
    match: { project: projectId },
    queryParams: { currentPage, searchValue, sort },
    searchableFields: ["name"],
    sortableFields: ["name", "createdAt"],
  });

  const { data, count, totalPages } = await FileService.paginate(query);
  return { data, count, currentPage, totalPages };
}

export async function uploadProjectFiles(
  { projectId, files, tags = [] }: UploadProjectFilesInput,
  context: ControllerContext,
) {
  const { user, project } = await getProject(projectId, context, "canUpdate");

  if (project.isUploadingFiles || project.isConvertingFiles) {
    throw { statusCode: 409, message: "An upload is already in progress." };
  }

  const tagIds = [...new Set(tags)];
  const ownedTagCount = await TagService.count({
    _id: { $in: tagIds },
    team: project.team,
  });
  if (ownedTagCount !== tagIds.length) {
    throw { statusCode: 400, message: "Invalid tags" };
  }

  try {
    await processUploadedFiles({
      projectId,
      files,
      team: project.team as string,
      userId: user._id,
      tags: tagIds,
    });
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    throw {
      statusCode: 400,
      code: "files",
      message: `File processing failed: ${errorMessage}`,
    };
  }

  if (!project.hasSetupProject) {
    await ProjectService.updateById(projectId, { hasSetupProject: true });
  }

  trackServerEvent({ name: "sessions_uploaded", userId: user._id });

  return { data: { success: true } };
}
