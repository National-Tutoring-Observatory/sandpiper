import { isValidObjectId } from "mongoose";
import trackServerEvent from "~/modules/analytics/helpers/trackServerEvent.server";
import ProjectAuthorization from "~/modules/projects/authorization";
import { ProjectService } from "~/modules/projects/project";
import type { ControllerContext } from "../api/api.types";
import insertMtmDataset from "./services/insertMtmDataset.server";

export async function insertProjectMtmDataset(
  { projectId }: { projectId: string },
  { user }: ControllerContext,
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

  if (!ProjectAuthorization.canUpdate(user, project)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  if (project.isUploadingFiles || project.isConvertingFiles) {
    throw { statusCode: 409, message: "An upload is already in progress." };
  }

  if (project.hasMtmDataset) {
    throw { statusCode: 409, message: "MTM dataset has already been added." };
  }

  try {
    await ProjectService.updateById(projectId, { hasSetupProject: true });
    await insertMtmDataset({ projectId });
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    throw {
      statusCode: 500,
      message: `MTM dataset insertion failed: ${errorMessage}`,
    };
  }

  trackServerEvent({ name: "mtm_dataset_inserted", userId: user._id });

  return { data: { success: true } };
}
