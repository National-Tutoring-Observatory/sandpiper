import type { Route } from "../api/api.types";
import { uploadHumanCsv } from "./humanAnnotations.services";
import type { UploadHumanCsvInput } from "./humanAnnotations.types";

const controller: Route["controller"] = {
  create: async ({ params, body, files }, context) => {
    const { runSetId } = params;
    const { headers, sessionIds, annotators } = body as Pick<
      UploadHumanCsvInput,
      "headers" | "sessionIds" | "annotators"
    >;
    const [csv] = files;
    return uploadHumanCsv(
      { runSetId, headers, sessionIds, annotators, csv },
      context,
    );
  },
};

export default controller;
