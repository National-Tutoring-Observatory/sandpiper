import type { Annotation } from "~/modules/sessions/sessions.types";

export type VoteAnnotationInput = {
  runId: string;
  sessionId: string;
  utteranceId: string;
  annotationIndex: number;
  markedAs?: NonNullable<Annotation["markedAs"]>;
  votingReason?: string;
};
