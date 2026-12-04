import fse from "fs-extra";
import { json2csv } from "json-2-csv";
import { isValidObjectId } from "mongoose";
import path from "path";
import { z } from "zod";
import ProjectAuthorization from "~/modules/projects/authorization";
import { ProjectService } from "~/modules/projects/project";
import { RunSetService } from "~/modules/runSets/runSet";
import { SessionService } from "~/modules/sessions/session";
import getStorageAdapter from "~/modules/storage/helpers/getStorageAdapter";
import type { ControllerContext } from "../api/api.types";
import buildAnnotationSchemaFromHeaders from "./helpers/buildAnnotationSchemaFromHeaders";
import buildAnnotationTemplateColumns from "./helpers/buildAnnotationTemplateColumns";
import buildAnnotationTemplateRows from "./helpers/buildAnnotationTemplateRows";
import type {
  AnalyzeHumanCsvInput,
  AnnotationTemplateConfig,
  AnnotationTemplateInput,
  RunSetIdInput,
  UploadHumanCsvInput,
} from "./humanAnnotations.types";
import analyzeHumanCsv from "./services/analyzeHumanCsv.server";
import createHumanRun from "./services/createHumanRun.server";
import uploadHumanAnnotations from "./services/uploadHumanAnnotations.server";

const templateConfigSchema = z.object({
  annotators: z.array(z.string()).min(1),
  fields: z
    .array(z.object({ fieldKey: z.string(), slots: z.number().int().min(1) }))
    .min(1),
});

async function getRunSet(
  { runSetId }: RunSetIdInput,
  { user }: ControllerContext,
) {
  if (!user) {
    throw { statusCode: 401, message: "Authentication required" };
  }

  const runSet = isValidObjectId(runSetId)
    ? await RunSetService.findById(runSetId)
    : null;
  if (!runSet) {
    throw { statusCode: 404, message: "Run set not found" };
  }

  const project = await ProjectService.findById(runSet.project);
  if (!project) {
    throw { statusCode: 404, message: "Project not found" };
  }

  if (!ProjectAuthorization.Runs.canManage(user, project)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  return runSet;
}

function parseTemplateConfig(config: string): AnnotationTemplateConfig {
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(config, "base64").toString("utf8"));
  } catch {
    throw { statusCode: 400, message: "Invalid config parameter" };
  }

  const result = templateConfigSchema.safeParse(parsed);
  if (!result.success) {
    throw {
      statusCode: 400,
      message: "Config must include annotators and fields",
    };
  }
  return result.data;
}

export async function analyzeRunSetHumanCsv(
  { runSetId, headers, sessionIds }: AnalyzeHumanCsvInput,
  context: ControllerContext,
) {
  await getRunSet({ runSetId }, context);
  return { data: await analyzeHumanCsv({ headers, sessionIds, runSetId }) };
}

export async function uploadHumanCsv(
  { runSetId, headers, sessionIds, annotators, csv }: UploadHumanCsvInput,
  context: ControllerContext,
) {
  const runSet = await getRunSet({ runSetId }, context);

  const analysis = await analyzeHumanCsv({ headers, sessionIds, runSetId });
  if (analysis.missingSessionNames.length > 0) {
    throw {
      statusCode: 400,
      message: `CSV is missing sessions from the run set: ${analysis.missingSessionNames.join(", ")}`,
    };
  }

  const csvPath = `storage/${runSet.project}/uploads/${path.basename(csv.originalName)}`;
  await getStorageAdapter().upload({
    file: { buffer: csv.buffer, size: csv.size, type: "text/csv" },
    uploadPath: csvPath,
  });

  const annotationSchema = buildAnnotationSchemaFromHeaders(headers);
  const matchedSessionIds = analysis.matchedSessions.map((s) => s._id);
  const runIds: string[] = [];

  for (const annotator of annotators) {
    const run = await createHumanRun({
      project: runSet.project,
      name: annotator,
      annotationType: runSet.annotationType as "PER_UTTERANCE" | "PER_SESSION",
      sessionIds: matchedSessionIds,
      annotationSchema,
    });
    runIds.push(run._id);
  }

  const addResult = await RunSetService.addRunsToRunSet(runSetId, runIds);
  if (addResult.errors.length > 0) {
    throw { statusCode: 400, message: addResult.errors.join(", ") };
  }

  await uploadHumanAnnotations({
    runIds,
    annotators,
    headers,
    csvPath,
    projectId: runSet.project,
    matchedSessions: analysis.matchedSessions,
  });

  return { data: { runIds } };
}

export async function createAnnotationTemplate(
  { runSetId, config }: AnnotationTemplateInput,
  context: ControllerContext,
) {
  const runSet = await getRunSet({ runSetId }, context);
  const templateConfig = parseTemplateConfig(config);

  const sessions = await SessionService.find({
    match: { _id: { $in: runSet.sessions } },
  });

  const storage = getStorageAdapter();
  const sessionTranscripts = [];
  for (const session of sessions) {
    const downloadedPath = await storage.download({
      sourcePath: `storage/${runSet.project}/preAnalysis/${session._id}/${session.name}`,
    });
    const json = await fse.readJSON(downloadedPath);
    sessionTranscripts.push({
      sessionName: session.name,
      transcript: json.transcript || [],
    });
  }

  const columns = buildAnnotationTemplateColumns(templateConfig);
  const rows = buildAnnotationTemplateRows(sessionTranscripts, columns);

  return {
    data: {
      csv: json2csv(rows, { keys: columns, emptyFieldValue: "" }),
      filename: `annotation-template-${runSet.name}.csv`,
    },
  };
}
