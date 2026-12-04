import type { Route } from "../api/api.types";
import { analyzeRunSetHumanCsv } from "./humanAnnotations.services";
import type { AnalyzeHumanCsvInput } from "./humanAnnotations.types";

const controller: Route["controller"] = {
  create: async ({ params, body }, context) => {
    const { runSetId } = params;
    const { headers, sessionIds } = body as Omit<
      AnalyzeHumanCsvInput,
      "runSetId"
    >;
    return analyzeRunSetHumanCsv({ runSetId, headers, sessionIds }, context);
  },
};

export default controller;
