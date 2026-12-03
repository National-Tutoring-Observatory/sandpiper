import { isValidObjectId } from "mongoose";
import buildQueryFromParams from "~/modules/app/helpers/buildQueryFromParams";
import { findModelByCode } from "~/modules/llm/modelRegistry";
import ProjectAuthorization from "~/modules/projects/authorization";
import { ProjectService } from "~/modules/projects/project";
import { PromptService } from "~/modules/prompts/prompt";
import { RunService } from "~/modules/runs/run";
import { RunSetService } from "~/modules/runSets/runSet";
import type { ControllerContext } from "../api/api.types";
import { EvaluationService } from "./evaluation";
import type {
  CreateEvaluationInput,
  EvaluationIdInput,
  GetEvaluationsInput,
  RunSetInput,
  StartAdjudicationInput,
} from "./evaluations.types";
import getEvaluationCompatibleRuns from "./helpers/getEvaluationCompatibleRuns";
import getRunDisabledReason from "./helpers/getRunDisabledReason";
import isAbleToCreateEvaluation from "./helpers/isAbleToCreateEvaluation";

function notFound(message: string) {
  return { statusCode: 404, message };
}

function invalidInput(code: string, message: string) {
  return { statusCode: 400, code, message };
}

async function getRunSet(
  { projectId, runSetId }: RunSetInput,
  { user }: ControllerContext,
  permission: "canView" | "canManageRuns",
) {
  if (!user) {
    throw { statusCode: 401, message: "Authentication required" };
  }

  const project = isValidObjectId(projectId)
    ? await ProjectService.findById(projectId)
    : null;
  if (!project) {
    throw notFound("Project not found");
  }

  const isAllowed =
    permission === "canView"
      ? ProjectAuthorization.canView(user, project)
      : ProjectAuthorization.Runs.canManage(user, project);
  if (!isAllowed) {
    throw { statusCode: 403, message: "Access denied" };
  }

  const runSet = isValidObjectId(runSetId)
    ? await RunSetService.findOne({ _id: runSetId, project: projectId })
    : null;
  if (!runSet) {
    throw notFound("Run set not found");
  }

  return { user, project, runSet };
}

async function getEvaluation({ evaluationId, runSetId }: EvaluationIdInput) {
  const evaluation = isValidObjectId(evaluationId)
    ? await EvaluationService.findOne({ _id: evaluationId, runSet: runSetId })
    : null;
  if (!evaluation) {
    throw notFound("Evaluation not found");
  }
  return evaluation;
}

export async function getEvaluationsByRunSet(
  {
    projectId,
    runSetId,
    currentPage = 1,
    searchValue,
    sort = "-createdAt",
  }: GetEvaluationsInput,
  context: ControllerContext,
) {
  await getRunSet({ projectId, runSetId }, context, "canView");

  const query = buildQueryFromParams({
    match: { runSet: runSetId },
    queryParams: { currentPage, searchValue, sort },
    searchableFields: ["name"],
    sortableFields: ["name", "createdAt"],
  });

  const { data, count, totalPages } = await EvaluationService.paginate({
    match: query.match,
    sort: query.sort,
    page: query.page,
  });
  return { data, count, currentPage, totalPages };
}

export async function createEvaluation(
  {
    projectId,
    runSetId,
    name,
    baseRun,
    selectedRuns,
    selectedAnnotationFields,
  }: CreateEvaluationInput,
  context: ControllerContext,
) {
  const { runSet } = await getRunSet(
    { projectId, runSetId },
    context,
    "canManageRuns",
  );

  if (!isAbleToCreateEvaluation(runSet)) {
    throw invalidInput(
      "runs",
      "At least 2 runs are required to create an evaluation",
    );
  }
  if (!name.trim()) {
    throw invalidInput("name", "Evaluation name is required");
  }
  if (!baseRun) {
    throw invalidInput("baseRun", "A base run must be selected");
  }
  if (selectedRuns.length < 1) {
    throw invalidInput("runs", "At least 1 comparison run must be selected");
  }
  if (selectedAnnotationFields.length < 1) {
    throw invalidInput(
      "annotationFields",
      "At least 1 annotation field must be selected",
    );
  }

  const allRunIds = [baseRun, ...selectedRuns];
  const fetchedRuns = allRunIds.every((id) => isValidObjectId(id))
    ? await RunService.find({
        match: { _id: { $in: allRunIds }, project: projectId },
      })
    : [];
  if (fetchedRuns.length !== allRunIds.length) {
    throw invalidInput("runs", "One or more runs could not be found");
  }

  const nonSelectableRun = fetchedRuns.find(
    (run) => !!getRunDisabledReason(run),
  );
  if (nonSelectableRun) {
    throw invalidInput(
      "runs",
      `Run "${nonSelectableRun.name}" is not selectable: ${getRunDisabledReason(nonSelectableRun)}`,
    );
  }

  const compatible = getEvaluationCompatibleRuns(fetchedRuns, baseRun);
  if (compatible.length !== selectedRuns.length) {
    throw invalidInput(
      "runs",
      "All runs must share the same sessions and at least one annotation field",
    );
  }

  const evaluation = await EvaluationService.create({
    name: name.trim(),
    project: projectId,
    runSet: runSetId,
    baseRun,
    runs: allRunIds,
    annotationFields: selectedAnnotationFields,
    isRunning: true,
  });

  EvaluationService.start(evaluation);

  return { data: evaluation };
}

export async function getEvaluationById(
  input: EvaluationIdInput,
  context: ControllerContext,
) {
  await getRunSet(input, context, "canView");
  const evaluation = await getEvaluation(input);

  const evaluationRuns = await RunService.find({
    match: { _id: { $in: evaluation.runs } },
  });
  const firstRunWithPrompt = evaluationRuns.find((r) => !r.isHuman && r.prompt);
  const evaluationPrompt =
    firstRunWithPrompt && firstRunWithPrompt.promptVersion !== undefined
      ? {
          promptId: String(firstRunWithPrompt.prompt),
          promptVersion: firstRunWithPrompt.promptVersion,
        }
      : null;

  return { data: { evaluation, evaluationRuns, evaluationPrompt } };
}

export async function startAdjudication(
  {
    projectId,
    runSetId,
    evaluationId,
    selectedRuns,
    modelCode,
    promptId,
    promptVersion,
  }: StartAdjudicationInput,
  context: ControllerContext,
) {
  const { user, project, runSet } = await getRunSet(
    { projectId, runSetId },
    context,
    "canManageRuns",
  );
  await getEvaluation({ projectId, runSetId, evaluationId });

  if (selectedRuns.length < 2) {
    throw invalidInput("runs", "At least 2 runs must be selected");
  }

  const runSetRunIds = new Set(runSet.runs ?? []);
  if (!selectedRuns.every((id) => runSetRunIds.has(id))) {
    throw invalidInput("runs", "Selected runs must belong to this run set");
  }

  if (!findModelByCode(modelCode)) {
    throw invalidInput("model", "Invalid model");
  }

  const teamId =
    typeof project.team === "string" ? project.team : project.team._id;
  const prompt = isValidObjectId(promptId)
    ? await PromptService.findOne({ _id: promptId, team: teamId })
    : null;
  if (!prompt) {
    throw notFound("Prompt not found");
  }

  await EvaluationService.startAdjudication({
    evaluationId,
    selectedRunIds: selectedRuns,
    modelCode,
    projectId,
    runSetId,
    promptId,
    promptVersion,
    userId: user._id,
  });

  return { data: { evaluationId } };
}
