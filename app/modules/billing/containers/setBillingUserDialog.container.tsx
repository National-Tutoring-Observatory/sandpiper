import { useState } from "react";
import useCache from "~/modules/cache/hooks/useCache";
import type { User } from "~/modules/users/users.types";
import SetBillingUserDialog from "../components/setBillingUserDialog";

export default function SetBillingUserDialogContainer({
  teamId,
  currentBillingUserId,
  onSetBillingUserClicked,
}: {
  teamId: string;
  currentBillingUserId?: string;
  onSetBillingUserClicked: (userId: string) => void;
}) {
  const [searchValue, setSearchValue] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const teamMembers = useCache({
    api: `/api/teams/${teamId}/members`,
    query: { currentPage, searchValue: searchValue || undefined },
  });

  const onSearchValueChanged = (value: string) => {
    setSearchValue(value);
    setCurrentPage(1);
  };

  const onPaginationChanged = (page: number) => {
    setCurrentPage(page);
  };

  const members = (teamMembers.data ?? []) as User[];
  const totalPages = teamMembers.totalPages ?? 1;

  return (
    <SetBillingUserDialog
      members={members}
      currentBillingUserId={currentBillingUserId}
      searchValue={searchValue}
      currentPage={currentPage}
      totalPages={totalPages}
      isSyncing={teamMembers.isFetching}
      onSetBillingUserClicked={onSetBillingUserClicked}
      onSearchValueChanged={onSearchValueChanged}
      onPaginationChanged={onPaginationChanged}
    />
  );
}
