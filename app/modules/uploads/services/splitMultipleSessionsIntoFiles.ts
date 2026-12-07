import type { UploadedFile } from "~/modules/api/api.types";
import { SUPPORTED_FILE_TYPES } from "~/modules/files/constants";
import detectFileType from "~/modules/files/helpers/detectFileType";
import parseCSV from "../parsers/csvParser";
import parseJSONL from "../parsers/jsonlParser";

export default async function splitMultipleSessionsIntoFiles({
  files,
}: {
  files: UploadedFile[];
}): Promise<UploadedFile[]> {
  if (files.length === 0) {
    throw new Error("No files provided.");
  }

  const splitFiles: UploadedFile[] = [];
  const sessionIds = new Set<string>();

  for (const file of files) {
    const detectedType = detectFileType(file.originalName);

    if (!detectedType || !SUPPORTED_FILE_TYPES.includes(detectedType)) {
      throw new Error(
        `Unsupported file type: "${file.originalName}". Only ${SUPPORTED_FILE_TYPES.join(", ")} files are allowed.`,
      );
    }

    const fileContents = file.buffer.toString("utf8");
    let sessionDataMap: ReturnType<typeof parseJSONL>;

    try {
      if (detectedType === "JSONL") {
        sessionDataMap = parseJSONL(fileContents);
      } else if (detectedType === "CSV") {
        sessionDataMap = parseCSV(fileContents);
      } else {
        throw new Error(`Unsupported file type: ${detectedType}`);
      }
    } catch (error) {
      throw new Error(
        `Error parsing ${detectedType} file "${file.originalName}"`,
        {
          cause: error,
        },
      );
    }

    // Check for session_id collisions
    for (const sessionId of Object.keys(sessionDataMap)) {
      if (sessionIds.has(sessionId)) {
        throw new Error(
          `Session ID collision detected: "${sessionId}" appears in multiple files. Each session must have a unique ID.`,
        );
      }
      sessionIds.add(sessionId);
    }

    for (const [sessionId, sessionData] of Object.entries(sessionDataMap)) {
      const splitFileName = `${sessionId.replace(/\.[^.]+$/, "")}.json`;

      const buffer = Buffer.from(JSON.stringify(sessionData));

      splitFiles.push({
        originalName: splitFileName,
        mimeType: "application/json",
        size: buffer.length,
        buffer,
      });
    }
  }

  return splitFiles;
}
