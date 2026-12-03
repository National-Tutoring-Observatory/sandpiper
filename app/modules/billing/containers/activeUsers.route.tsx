import { redirect } from "react-router";
import { useSearchQueryParams } from "~/modules/app/hooks/useSearchQueryParams";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import { userIsSuperAdmin } from "~/modules/authorization/helpers/superAdmin";
import useCache from "~/modules/cache/hooks/useCache";
import ActiveUsersTable from "../components/activeUsers";

import type { Route } from "./+types/activeUsers.route";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireAuth({ request });

  if (!userIsSuperAdmin(user)) {
    return redirect("/");
  }

  return {};
}

export default function ActiveUsersRoute() {
  const {
    currentPage,
    setCurrentPage,
    sortValue,
    setSortValue,
    filtersValues,
    setFiltersValues,
    isSyncing,
  } = useSearchQueryParams({
    searchValue: "",
    currentPage: 1,
    sortValue: "-totalBilledCosts",
    filters: { minSpend: "5" },
  });

  const minSpend =
    typeof filtersValues.minSpend === "string"
      ? filtersValues.minSpend
      : undefined;

  const activeTeams = useCache({
    api: "/api/billing/active-teams",
    query: { currentPage, sort: sortValue || undefined, minSpend },
  });

  return (
    <ActiveUsersTable
      rows={activeTeams.data ?? []}
      totalPages={activeTeams.totalPages ?? 1}
      currentPage={currentPage}
      sortValue={sortValue}
      filtersValues={filtersValues}
      isSyncing={isSyncing || activeTeams.isFetching}
      onPaginationChanged={setCurrentPage}
      onSortValueChanged={setSortValue}
      onFiltersValueChanged={setFiltersValues}
    />
  );
}
