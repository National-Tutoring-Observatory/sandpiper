import type { UploadedFile } from "~/modules/api/api.types";

export interface File {
  _id: string;
  name: string;
  project: string;
  fileType: string;
  hasUploaded?: boolean;
  createdAt?: string;
  createdBy?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type FileType = "CSV" | "JSON" | "JSONL" | "VTT";

export type GetFilesInput = {
  projectId: string;
  currentPage?: number;
  searchValue?: string;
  sort?: string;
};

export type UploadProjectFilesInput = {
  projectId: string;
  files: UploadedFile[];
  tags?: string[];
};
