import fse from "fs-extra";
import { isValidObjectId } from "mongoose";
import ProjectAuthorization from "~/modules/projects/authorization";
import { ProjectService } from "~/modules/projects/project";
import { RunService } from "~/modules/runs/run";
import { SessionService } from "~/modules/sessions/session";
import type {
  Annotation,
  SessionFile,
} from "~/modules/sessions/sessions.types";
import getStorageAdapter from "~/modules/storage/helpers/getStorageAdapter";
import type { ControllerContext } from "../api/api.types";
import type { VoteAnnotationInput } from "./annotations.types";

function updateAnnotationVote(
  annotation: Annotation,
  {
    markedAs,
    votingReason,
  }: Pick<VoteAnnotationInput, "markedAs" | "votingReason">,
) {
  if (markedAs) {
    const isSameVote = annotation.markedAs === markedAs;
    annotation.markedAs = isSameVote ? undefined : markedAs;
    annotation.votingReason = undefined;
  }

  if (votingReason !== undefined) {
    annotation.votingReason = votingReason;
  }
}

export async function voteOnAnnotation(
  {
    runId,
    sessionId,
    utteranceId,
    annotationIndex,
    markedAs,
    votingReason,
  }: VoteAnnotationInput,
  { user }: ControllerContext,
) {
  if (!isValidObjectId(runId) || !isValidObjectId(sessionId)) {
    throw { statusCode: 404, message: "Run not found" };
  }

  const run = await RunService.findById(runId);
  if (!run) {
    throw { statusCode: 404, message: "Run not found" };
  }

  const projectId = run.project as string;
  const project = await ProjectService.findById(projectId);
  if (!project) {
    throw { statusCode: 404, message: "Project not found" };
  }

  if (!user || !ProjectAuthorization.Annotations.canManage(user, project)) {
    throw {
      statusCode: 403,
      message:
        "You do not have permission to update annotations in this project.",
    };
  }

  const session = await SessionService.findOne({
    _id: sessionId,
    project: projectId,
  });
  if (!session) {
    throw { statusCode: 404, message: "Session not found" };
  }

  const sessionPath = `storage/${projectId}/runs/${runId}/${sessionId}/${session.name}`;
  const storage = getStorageAdapter();
  const downloadedPath = await storage.download({ sourcePath: sessionPath });
  const sessionFile: SessionFile = await fse.readJSON(downloadedPath);

  const annotations =
    run.annotationType === "PER_UTTERANCE"
      ? sessionFile.transcript.find(
          (utterance) => utterance._id === utteranceId,
        )?.annotations
      : sessionFile.annotations;
  const annotation = annotations?.[annotationIndex];
  if (!annotation) {
    throw { statusCode: 404, message: "Annotation not found" };
  }

  updateAnnotationVote(annotation, { markedAs, votingReason });

  const buffer = Buffer.from(JSON.stringify(sessionFile));
  await storage.upload({
    file: { buffer, size: buffer.length, type: "application/json" },
    uploadPath: sessionPath,
  });

  return { data: annotation };
}
