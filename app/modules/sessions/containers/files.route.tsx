import { redirect, useNavigate, useSearchParams } from "react-router";
import { useSearchQueryParams } from "~/modules/app/hooks/useSearchQueryParams";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import useCache from "~/modules/cache/hooks/useCache";
import ProjectAuthorization from "~/modules/projects/authorization";
import { projectUploadFilesUrl } from "~/modules/projects/helpers/projectUrls";
import { ProjectService } from "~/modules/projects/project";
import Files from "../components/files";
import type { Route } from "./+types/files.route";

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireAuth({ request });

  const project = await ProjectService.findOne({
    _id: params.projectId,
    team: params.teamId,
  });
  if (!project) {
    return redirect("/");
  }

  if (!ProjectAuthorization.canView(user, project)) {
    return redirect("/");
  }

  const canUpdate = ProjectAuthorization.canUpdate(user, project);
  const isProcessing = project.isUploadingFiles || project.isConvertingFiles;

  return { projectId: params.projectId, canUpdate, isProcessing };
}

export default function ProjectFilesRoute({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { projectId, canUpdate, isProcessing } = loaderData;
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();

  const {
    searchValue,
    setSearchValue,
    currentPage,
    setCurrentPage,
    sortValue,
    setSortValue,
    isSyncing,
  } = useSearchQueryParams({
    searchValue: "",
    currentPage: 1,
    sortValue: "-createdAt",
    filters: {},
  });

  const files = useCache({
    api: `/api/projects/${projectId}/files`,
    query: {
      currentPage,
      searchValue: searchParams.get("searchValue") || undefined,
      sort: sortValue || undefined,
    },
  });

  const actions =
    canUpdate && !isProcessing
      ? [{ action: "UPLOAD_FILES", text: "Upload files" }]
      : [];

  const onActionClicked = (action: string) => {
    if (action === "UPLOAD_FILES") {
      navigate(projectUploadFilesUrl(params.teamId, projectId));
    }
  };

  return (
    <Files
      files={files.data ?? []}
      actions={actions}
      searchValue={searchValue}
      currentPage={currentPage}
      totalPages={files.totalPages ?? 1}
      sortValue={sortValue}
      isSyncing={isSyncing || files.isFetching}
      onActionClicked={onActionClicked}
      onSearchValueChanged={setSearchValue}
      onPaginationChanged={setCurrentPage}
      onSortValueChanged={setSortValue}
    />
  );
}
