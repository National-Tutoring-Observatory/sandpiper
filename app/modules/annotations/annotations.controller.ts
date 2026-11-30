import type { Route } from "../api/api.types";
import { voteOnAnnotation } from "./annotations.services";
import type { VoteAnnotationInput } from "./annotations.types";

const controller: Route["controller"] = {
  update: async ({ params, body }, context) => {
    const { markedAs, votingReason } = body as Pick<
      VoteAnnotationInput,
      "markedAs" | "votingReason"
    >;
    return voteOnAnnotation(
      {
        runId: params.runId,
        sessionId: params.sessionId,
        utteranceId: params.utteranceId,
        annotationIndex: Number(params.annotationIndex),
        markedAs,
        votingReason,
      },
      context,
    );
  },
};

export default controller;
