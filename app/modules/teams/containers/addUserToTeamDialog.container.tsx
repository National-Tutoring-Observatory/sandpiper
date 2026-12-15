import { useState } from "react";
import useCache from "~/modules/cache/hooks/useCache";
import type { User } from "~/modules/users/users.types";
import AddUserToTeamDialog from "../components/addUserToTeamDialog";
import type { TeamRole } from "../teams.types";

export default function AddUserToTeamDialogContainer({
  teamId,
  onAddUsersClicked,
}: {
  teamId: string;
  onAddUsersClicked: (users: Array<{ userId: string; role: TeamRole }>) => void;
}) {
  const [selectedUsers, setSelectedUsers] = useState<Record<string, TeamRole>>(
    {},
  );
  const [searchValue, setSearchValue] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const availableUsers = useCache({
    api: `/api/teams/${teamId}/available-users`,
    query: { currentPage, searchValue: searchValue || undefined },
  });

  const onSelectUserToggled = (userId: string) => {
    setSelectedUsers((prev) => {
      if (userId in prev) {
        const { [userId]: _, ...rest } = prev;
        return rest;
      }
      return { ...prev, [userId]: "MEMBER" };
    });
  };

  const onUserRoleChanged = (userId: string, role: TeamRole) => {
    setSelectedUsers((prev) => ({ ...prev, [userId]: role }));
  };

  const onSearchValueChanged = (value: string) => {
    setSearchValue(value);
    setCurrentPage(1);
  };

  const onPaginationChanged = (page: number) => {
    setCurrentPage(page);
  };

  const users = (availableUsers.data ?? []) as User[];
  const totalPages = availableUsers.totalPages ?? 1;
  const selectedCount = Object.keys(selectedUsers).length;

  return (
    <AddUserToTeamDialog
      users={users}
      selectedUsers={selectedUsers}
      searchValue={searchValue}
      currentPage={currentPage}
      totalPages={totalPages}
      isSubmitButtonDisabled={selectedCount === 0}
      onAddUsersClicked={() =>
        onAddUsersClicked(
          Object.entries(selectedUsers).map(([userId, role]) => ({
            userId,
            role,
          })),
        )
      }
      onSelectUserToggled={onSelectUserToggled}
      onUserRoleChanged={onUserRoleChanged}
      isSyncing={availableUsers.isFetching}
      onSearchValueChanged={onSearchValueChanged}
      onPaginationChanged={onPaginationChanged}
    />
  );
}
