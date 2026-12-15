import { useContext } from "react";
import { redirect, useSearchParams } from "react-router";
import { toast } from "sonner";
import { useSearchQueryParams } from "~/modules/app/hooks/useSearchQueryParams";
import { AuthenticationContext } from "~/modules/authentication/authentication.context";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import { userIsSuperAdmin } from "~/modules/authorization/helpers/superAdmin";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog from "~/modules/dialogs/addDialog";
import AdminUsers from "../components/adminUsers";
import EditUserDialog from "../components/editUserDialog";
import UserDetailDialog from "../components/userDetailDialog";
import type { User, UserWithTeamNames } from "../users.types";
import AssignSuperAdminDialogContainer from "./assignSuperAdminDialogContainer";
import RevokeSuperAdminDialogContainer from "./revokeSuperAdminDialogContainer";

import type { Route } from "./+types/adminUsers.route";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireAuth({ request });

  if (!userIsSuperAdmin(user)) {
    return redirect("/");
  }

  return {};
}

export default function UserManagementRoute() {
  const currentUser = useContext(AuthenticationContext) as User;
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
    sortValue: "username",
    filters: {},
  });

  const {
    searchValue: auditSearchValue,
    setSearchValue: setAuditSearchValue,
    currentPage: auditCurrentPage,
    setCurrentPage: setAuditCurrentPage,
    sortValue: auditSortValue,
    setSortValue: setAuditSortValue,
    isSyncing: isAuditSyncing,
  } = useSearchQueryParams(
    {
      searchValue: "",
      currentPage: 1,
      sortValue: "-createdAt",
      filters: {},
    },
    { paramPrefix: "audit" },
  );

  const usersApi = "/api/users";
  const usersCache = useCache({
    api: usersApi,
    query: {
      currentPage,
      searchValue: searchParams.get("searchValue") || undefined,
      sort: sortValue || undefined,
    },
  });
  const users = (usersCache.data ?? []) as UserWithTeamNames[];

  const audits = useCache({
    api: "/api/audits",
    query: {
      currentPage: auditCurrentPage,
      searchValue: searchParams.get("auditSearchValue") || undefined,
      sort: auditSortValue || undefined,
      actions: "ADD_SUPERADMIN,REMOVE_SUPERADMIN",
    },
  });

  const breadcrumbs = [{ text: "Users" }];

  const showError = (error: Error) => {
    toast.error(error.message || "An error occurred");
  };

  const submitAssignSuperAdmin = (targetUserId: string) => (reason: string) => {
    usersCache.mutate(
      {
        api: `${usersApi}/${targetUserId}/super-admin`,
        method: "POST",
        data: { reason },
      },
      {
        onSuccess: () => {
          toast.success("User promoted to super admin");
          addDialog(null);
          audits.fetch();
        },
        onError: showError,
      },
    );
  };

  const submitRevokeSuperAdmin = (targetUserId: string) => (reason: string) => {
    usersCache.mutate(
      {
        api: `${usersApi}/${targetUserId}/super-admin/revoke`,
        method: "POST",
        data: { reason },
      },
      {
        onSuccess: () => {
          toast.success("Super admin status revoked");
          addDialog(null);
          audits.fetch();
        },
        onError: showError,
      },
    );
  };

  const openEditUserDialog = (targetUser: User) => {
    addDialog(
      <EditUserDialog
        user={targetUser}
        onUserUpdated={() => {
          toast.success("User updated");
          usersCache.fetch();
        }}
      />,
    );
  };

  const onItemActionClicked = ({
    id,
    action,
  }: {
    id: string;
    action: string;
  }) => {
    const targetUser = users.find((u) => u._id === id);
    if (!targetUser) return;

    if (action === "VIEW") {
      addDialog(<UserDetailDialog user={targetUser} />);
    } else if (action === "EDIT") {
      openEditUserDialog(targetUser);
    } else if (action === "ASSIGN_SUPER_ADMIN") {
      addDialog(
        <AssignSuperAdminDialogContainer
          targetUser={targetUser}
          isSubmitting={usersCache.isMutating}
          onAssignSuperAdminClicked={submitAssignSuperAdmin(id)}
        />,
      );
    } else if (action === "REVOKE_SUPER_ADMIN") {
      addDialog(
        <RevokeSuperAdminDialogContainer
          targetUser={targetUser}
          isSubmitting={usersCache.isMutating}
          onRevokeSuperAdminClicked={submitRevokeSuperAdmin(id)}
        />,
      );
    }
  };

  return (
    <AdminUsers
      users={users}
      audits={audits.data ?? []}
      auditSearchValue={auditSearchValue}
      auditSortValue={auditSortValue}
      auditCurrentPage={auditCurrentPage}
      auditTotalPages={audits.totalPages ?? 1}
      currentUser={currentUser}
      breadcrumbs={breadcrumbs}
      searchValue={searchValue}
      currentPage={currentPage}
      totalPages={usersCache.totalPages ?? 1}
      sortValue={sortValue}
      filtersValues={filtersValues}
      isSyncing={isSyncing || usersCache.isFetching}
      isAuditSyncing={isAuditSyncing || audits.isFetching}
      onItemActionClicked={onItemActionClicked}
      onSearchValueChanged={setSearchValue}
      onPaginationChanged={setCurrentPage}
      onSortValueChanged={setSortValue}
      onFiltersValueChanged={setFiltersValues}
      onAuditSearchChanged={setAuditSearchValue}
      onAuditPageChanged={setAuditCurrentPage}
      onAuditSortChanged={setAuditSortValue}
    />
  );
}
