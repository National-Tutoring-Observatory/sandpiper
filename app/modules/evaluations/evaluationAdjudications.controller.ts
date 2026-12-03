import type { Route } from "../api/api.types";
import { startAdjudication } from "./evaluations.services";
import type {
  EvaluationIdInput,
  StartAdjudicationInput,
} from "./evaluations.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { projectId, runSetId, evaluationId } = params;
    const { selectedRuns, modelCode, promptId, promptVersion } = body as Omit<
      StartAdjudicationInput,
      keyof EvaluationIdInput
    >;
    return startAdjudication(
      {
        projectId,
        runSetId,
        evaluationId,
        selectedRuns,
        modelCode,
        promptId,
        promptVersion,
      },
      context,
    );
  },
};

export default controller;
