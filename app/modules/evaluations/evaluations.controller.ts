import type { Route } from "../api/api.types";
import {
  createEvaluation,
  getEvaluationById,
  getEvaluationsByRunSet,
} from "./evaluations.services";
import type {
  CreateEvaluationInput,
  GetEvaluationsInput,
  RunSetInput,
} from "./evaluations.types";

const controller: Route["controller"] = {
  list: async ({ params, query }, context) => {
    const { projectId, runSetId } = params;
    const { currentPage, searchValue, sort } = query as Omit<
      GetEvaluationsInput,
      keyof RunSetInput
    >;
    return getEvaluationsByRunSet(
      { projectId, runSetId, currentPage, searchValue, sort },
      context,
    );
  },
  create: async ({ params, body }, context) => {
    const { projectId, runSetId } = params;
    const { name, baseRun, selectedRuns, selectedAnnotationFields } =
      body as Omit<CreateEvaluationInput, keyof RunSetInput>;
    return createEvaluation(
      {
        projectId,
        runSetId,
        name,
        baseRun,
        selectedRuns,
        selectedAnnotationFields,
      },
      context,
    );
  },
  read: async ({ params }, context) => {
    const { projectId, runSetId, evaluationId } = params;
    return getEvaluationById({ projectId, runSetId, evaluationId }, context);
  },
};

export default controller;
