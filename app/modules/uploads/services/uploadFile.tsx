import type { UploadedFile } from "~/modules/api/api.types";
import getStorageAdapter from "../../storage/helpers/getStorageAdapter";

export default async function uploadFile({
  file,
  uploadPath,
}: {
  file: UploadedFile;
  uploadPath: string;
}): Promise<void> {
  const storage = getStorageAdapter();
  await storage.upload({
    file: { buffer: file.buffer, type: file.mimeType, size: file.size },
    uploadPath,
  });
}
