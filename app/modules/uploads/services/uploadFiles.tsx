import path from "path";
import type { UploadedFile } from "~/modules/api/api.types";
import { FileService } from "~/modules/files/file";
import { ProjectService } from "~/modules/projects/project";
import { emitter } from "../../events/emitter";
import { getProjectFileStoragePath } from "../helpers/projectFileStorage";
import uploadFile from "./uploadFile";

export default async function uploadFiles({
  files,
  entityId,
}: {
  files: UploadedFile[];
  entityId: string;
}) {
  let completedFiles = 0;
  const fileIds: string[] = [];

  for (const file of files) {
    const name = path.basename(file.originalName);
    const newFile = await FileService.create({
      project: entityId,
      fileType: file.mimeType,
      name,
    });
    fileIds.push(newFile._id);

    const uploadPath = getProjectFileStoragePath(
      entityId,
      newFile._id,
      file.originalName,
    );
    await uploadFile({ file, uploadPath }).then(async () => {
      await FileService.updateById(newFile._id, {
        hasUploaded: true,
      });
      completedFiles++;
      emitter.emit("UPLOAD_FILES", {
        projectId: entityId,
        progress: Math.round((100 / files.length) * completedFiles),
        status: "RUNNING",
      });
    });
  }
  await ProjectService.updateById(entityId, { isUploadingFiles: false });
  emitter.emit("UPLOAD_FILES", {
    projectId: entityId,
    progress: 100,
    status: "DONE",
  });

  return fileIds;
}
