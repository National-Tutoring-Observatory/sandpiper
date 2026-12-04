import type { UploadedFile } from "~/modules/api/api.types";

export interface AnalysisResult {
  annotators: string[];
  annotationFields: string[];
  matchedSessions: { sessionId: string; name: string; _id: string }[];
  unmatchedSessionIds: string[];
  missingSessionNames: string[];
}

export interface AnnotationTemplateField {
  fieldKey: string;
  slots: number;
}

export interface AnnotationTemplateConfig {
  annotators: string[];
  fields: AnnotationTemplateField[];
}

export type RunSetIdInput = {
  runSetId: string;
};

export type AnalyzeHumanCsvInput = RunSetIdInput & {
  headers: string[];
  sessionIds: string[];
};

export type UploadHumanCsvInput = AnalyzeHumanCsvInput & {
  annotators: string[];
  csv: UploadedFile;
};

export type AnnotationTemplateInput = RunSetIdInput & {
  config: string;
};
