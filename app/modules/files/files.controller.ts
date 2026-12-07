import type { Route } from "../api/api.types";
import { getFiles, uploadProjectFiles } from "./files.services";
import type { GetFilesInput, UploadProjectFilesInput } from "./files.types";

const controller: Route["controller"] = {
  list: async ({ params, query }, context) => {
    const { projectId } = params;
    const { currentPage, searchValue, sort } = query as Omit<
      GetFilesInput,
      "projectId"
    >;
    return getFiles({ projectId, currentPage, searchValue, sort }, context);
  },
  create: async ({ params, body, files }, context) => {
    const { projectId } = params;
    const { tags } = body as Pick<UploadProjectFilesInput, "tags">;
    return uploadProjectFiles({ projectId, files, tags }, context);
  },
};

export default controller;
