import { useContext } from "react";
import { redirect, useSearchParams } from "react-router";
import { useSearchQueryParams } from "~/modules/app/hooks/useSearchQueryParams";
import { AuthenticationContext } from "~/modules/authentication/authentication.context";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import useCache from "~/modules/cache/hooks/useCache";
import type { User } from "~/modules/users/users.types";
import Teams from "../components/teams";
import type { Team } from "../teams.types";
import type { Route } from "./+types/teams.route";

export async function loader({ request }: Route.LoaderArgs) {
  const userSession = await requireAuth({ request });

  if (userSession.role !== "SUPER_ADMIN") return redirect("/");

  return {};
}

export function HydrateFallback() {
  return <div>Loading...</div>;
}

export default function TeamsRoute() {
  const user = useContext(AuthenticationContext) as User;
  const [searchParams] = useSearchParams();

  const {
    searchValue,
    setSearchValue,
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
    sortValue: "name",
    filters: {},
  });

  const teams = useCache({
    api: "/api/teams",
    query: {
      currentPage,
      searchValue: searchParams.get("searchValue") || undefined,
      sort: sortValue || undefined,
    },
  });
  const teamsWithBalances = (teams.data ?? []) as (Team & {
    balance: number;
  })[];
  const balances = Object.fromEntries(
    teamsWithBalances.map((team) => [team._id, team.balance]),
  );

  const breadcrumbs = [{ text: "Teams" }];

  return (
    <Teams
      teams={teamsWithBalances}
      user={user}
      balances={balances}
      breadcrumbs={breadcrumbs}
      searchValue={searchValue}
      currentPage={currentPage}
      totalPages={teams.totalPages ?? 1}
      filtersValues={filtersValues}
      sortValue={sortValue}
      isSyncing={isSyncing || teams.isFetching}
      onSearchValueChanged={setSearchValue}
      onPaginationChanged={setCurrentPage}
      onFiltersValueChanged={(filterValue) =>
        setFiltersValues({ ...filtersValues, ...filterValue })
      }
      onSortValueChanged={setSortValue}
    />
  );
}
