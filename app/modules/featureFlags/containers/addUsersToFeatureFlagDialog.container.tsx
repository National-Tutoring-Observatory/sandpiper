import { useState } from "react";
import useCache from "~/modules/cache/hooks/useCache";
import type { User } from "~/modules/users/users.types";
import AddUsersToFeatureFlagDialog from "../components/addUsersToFeatureFlagDialog";

export default function AddUsersToFeatureFlagDialogContainer({
  featureFlagId,
  onAddUsersClicked,
  isSubmitting = false,
}: {
  featureFlagId: string;
  onAddUsersClicked: (userIds: string[]) => void;
  isSubmitting?: boolean;
}) {
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [searchValue, setSearchValue] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const availableUsers = useCache({
    api: `/api/feature-flags/${featureFlagId}/available-users`,
    query: { searchValue: searchValue || undefined, currentPage },
  });

  const onSelectUserToggled = (userId: string) => {
    const updated = selectedUsers.includes(userId)
      ? selectedUsers.filter((id) => id !== userId)
      : [...selectedUsers, userId];
    setSelectedUsers(updated);
  };

  const onSearchValueChanged = (value: string) => {
    setSearchValue(value);
    setCurrentPage(1);
  };

  const onPaginationChanged = (page: number) => {
    setCurrentPage(page);
  };

  const users: User[] = availableUsers.data ?? [];
  const totalPages = availableUsers.totalPages ?? 1;

  return (
    <AddUsersToFeatureFlagDialog
      users={users}
      selectedUsers={selectedUsers}
      searchValue={searchValue}
      currentPage={currentPage}
      totalPages={totalPages}
      isSubmitButtonDisabled={selectedUsers.length === 0 || isSubmitting}
      onAddUsersClicked={() => onAddUsersClicked(selectedUsers)}
      onSelectUserToggled={onSelectUserToggled}
      isSyncing={availableUsers.isFetching}
      onSearchValueChanged={onSearchValueChanged}
      onPaginationChanged={onPaginationChanged}
      isSubmitting={isSubmitting}
    />
  );
}
