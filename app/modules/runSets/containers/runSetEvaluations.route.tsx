import { useNavigate, useOutletContext, useSearchParams } from "react-router";
import { useSearchQueryParams } from "~/modules/app/hooks/useSearchQueryParams";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import useCache from "~/modules/cache/hooks/useCache";
import isAbleToCreateEvaluation from "~/modules/evaluations/helpers/isAbleToCreateEvaluation";
import { projectRunSetUrl } from "~/modules/projects/helpers/projectUrls";
import RunSetEvaluations from "~/modules/runSets/components/runSetEvaluations";
import type { RunSet } from "~/modules/runSets/runSets.types";
import type { Route } from "./+types/runSetEvaluations.route";

export async function loader({ request }: Route.LoaderArgs) {
  await requireAuth({ request });
  return {};
}

export default function RunSetEvaluationsRoute({
  params,
}: Route.ComponentProps) {
  const { runSet, project } = useOutletContext<{
    runSet: RunSet;
    project: { _id: string; name: string };
  }>();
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

  const evaluations = useCache({
    api: `/api/projects/${project._id}/run-sets/${runSet._id}/evaluations`,
    query: {
      currentPage,
      searchValue: searchParams.get("searchValue") || undefined,
      sort: sortValue || undefined,
    },
  });

  const onItemClicked = (_id: string) => {};

  const onActionClicked = (action: string) => {
    if (action === "CREATE_EVALUATION") {
      navigate(
        `${projectRunSetUrl(params.teamId, project._id, runSet._id)}/create-evaluation`,
      );
    }
  };

  return (
    <RunSetEvaluations
      teamId={params.teamId}
      evaluations={evaluations.data ?? []}
      totalPages={evaluations.totalPages ?? 1}
      currentPage={currentPage}
      searchValue={searchValue}
      sortValue={sortValue}
      isSyncing={isSyncing || evaluations.isFetching}
      isAbleToCreateEvaluation={isAbleToCreateEvaluation(runSet)}
      onSearchValueChanged={setSearchValue}
      onCurrentPageChanged={setCurrentPage}
      onSortValueChanged={setSortValue}
      onItemClicked={onItemClicked}
      onActionClicked={onActionClicked}
    />
  );
}
