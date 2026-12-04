import sendCsv from "~/modules/billing/helpers/sendCsv";
import type { Route } from "../api/api.types";
import { createAnnotationTemplate } from "./humanAnnotations.services";

const controller: Route["controller"] = {
  list: async ({ params, query }, context) => {
    const { runSetId } = params;
    const { data } = await createAnnotationTemplate(
      { runSetId, config: query.config as string },
      context,
    );
    sendCsv(context.res, data);
    return { data: null };
  },
};

export default controller;
