import type { FiltersValues } from "@/components/ui/filters";
import { useQueryClient } from "@tanstack/react-query";
import find from "lodash/find";
import { useContext } from "react";
import { redirect, useOutletContext, useSearchParams } from "react-router";
import { toast } from "sonner";
import { useSearchQueryParams } from "~/modules/app/hooks/useSearchQueryParams";
import { AuthenticationContext } from "~/modules/authentication/authentication.context";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog from "~/modules/dialogs/addDialog";
import type { User } from "~/modules/users/users.types";
import TeamAuthorization from "../authorization";
import ConfirmRemoveUserDialog from "../components/confirmRemoveUserDialog";
import TeamUsers from "../components/teamUsers";
import type { Team, TeamAssignmentOption, TeamRole } from "../teams.types";
import type { Route } from "./+types/teamUsers.route";
import AddSuperAdminToTeamDialogContainer from "./addSuperAdminToTeamDialogContainer";
import AddUserToTeamDialogContainer from "./addUserToTeamDialog.container";
import InviteUserToTeamDialogContainer from "./inviteUserToTeamDialogContainer";

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireAuth({ request });
  if (!TeamAuthorization.Users.canView(user, params.teamId)) {
    return redirect("/");
  }

  return {};
}

export default function TeamUsersRoute() {
  const ctx = useOutletContext<{ team: Team }>();
  const user = useContext(AuthenticationContext) as User;
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const teamUsersApi = `/api/teams/${ctx.team._id}/users`;

  const refreshUser = () => {
    queryClient.invalidateQueries({ queryKey: ["/api/authentication"] });
    queryClient.invalidateQueries({ queryKey: ["/api/available-teams"] });
  };

  const showError = (error: Error) => {
    toast.error(error.message || "An error occurred");
  };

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
    sortValue: "username",
    filters: {},
  });

  const teamUsers = useCache({
    api: teamUsersApi,
    query: {
      searchValue: searchParams.get("searchValue") || undefined,
      sort: sortValue || undefined,
    },
  });

  const onAddUsersClicked = (
    users: Array<{ userId: string; role: TeamRole }>,
  ) => {
    teamUsers.mutate(
      { method: "POST", data: { users } },
      { onError: showError },
    );
  };

  const onAddSuperAdminClicked = (
    reason: string,
    option: TeamAssignmentOption,
  ) => {
    teamUsers.mutate(
      {
        api: `/api/teams/${ctx.team._id}/super-admin-access`,
        method: "POST",
        data: { reason, option },
      },
      { onSuccess: refreshUser, onError: showError },
    );
  };

  const onAddSuperAdminToTeamButtonClicked = () => {
    addDialog(
      <AddSuperAdminToTeamDialogContainer
        onAddSuperAdminClicked={onAddSuperAdminClicked}
      />,
    );
  };

  const onAddUserToTeamButtonClicked = () => {
    addDialog(
      <AddUserToTeamDialogContainer
        teamId={ctx.team._id}
        onAddUsersClicked={onAddUsersClicked}
      />,
    );
  };

  const onInviteUserToTeamButtonClicked = () => {
    addDialog(<InviteUserToTeamDialogContainer teamId={ctx.team._id} />);
  };

  const onChangeUserRoleClicked = (targetUser: User, newRole: TeamRole) => {
    teamUsers.mutate(
      {
        api: `${teamUsersApi}/${targetUser._id}`,
        method: "PUT",
        data: { role: newRole },
      },
      { onSuccess: refreshUser, onError: showError },
    );
  };

  const onRemoveUserFromTeamClicked = (userId: string) => {
    addDialog(
      <ConfirmRemoveUserDialog
        onConfirm={() => {
          teamUsers.mutate(
            { api: `${teamUsersApi}/${userId}`, method: "DELETE" },
            { onSuccess: refreshUser, onError: showError },
          );
        }}
      />,
    );
  };

  const onActionClicked = (action: string) => {
    switch (action) {
      case "REQUEST_ACCESS":
        onAddSuperAdminToTeamButtonClicked();
        break;
      case "ADD_USER":
        onAddUserToTeamButtonClicked();
        break;
      case "INVITE_USER":
        onInviteUserToTeamButtonClicked();
        break;
    }
  };

  const onItemActionClicked = ({
    id,
    action,
  }: {
    id: string;
    action: string;
  }) => {
    const targetUser = find(users, { _id: id });
    if (!targetUser) return null;
    switch (action) {
      case "REMOVE":
        onRemoveUserFromTeamClicked(targetUser._id);
        break;
      case "MAKE_ADMIN":
        onChangeUserRoleClicked(targetUser, "ADMIN");
        break;
      case "MAKE_MEMBER":
        onChangeUserRoleClicked(targetUser, "MEMBER");
        break;
    }
  };

  const users = (teamUsers.data ?? []) as User[];

  const onSearchValueChanged = (searchValue: string) => {
    setSearchValue(searchValue);
  };

  const onPaginationChanged = (currentPage: number) => {
    setCurrentPage(currentPage);
  };

  const onFiltersValueChanged = (filterValue: FiltersValues) => {
    setFiltersValues({ ...filtersValues, ...filterValue });
  };

  const onSortValueChanged = (sortValue: string) => {
    setSortValue(sortValue);
  };

  return (
    <TeamUsers
      users={users}
      team={ctx.team}
      user={user}
      searchValue={searchValue}
      currentPage={currentPage}
      totalPages={1}
      filtersValues={filtersValues}
      sortValue={sortValue}
      isSyncing={isSyncing || teamUsers.isFetching}
      onActionClicked={onActionClicked}
      onItemActionClicked={onItemActionClicked}
      onSearchValueChanged={onSearchValueChanged}
      onPaginationChanged={onPaginationChanged}
      onFiltersValueChanged={onFiltersValueChanged}
      onSortValueChanged={onSortValueChanged}
    />
  );
}
