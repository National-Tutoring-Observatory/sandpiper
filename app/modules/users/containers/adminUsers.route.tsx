import { useContext } from "react";
import { data, redirect, useSearchParams } from "react-router";
import { toast } from "sonner";
import { useSearchQueryParams } from "~/modules/app/hooks/useSearchQueryParams";
import { AuthenticationContext } from "~/modules/authentication/authentication.context";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import { userIsSuperAdmin } from "~/modules/authorization/helpers/superAdmin";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog from "~/modules/dialogs/addDialog";
import UserManagementAuthorization from "../authorization";
import AdminUsers from "../components/adminUsers";
import EditUserDialog from "../components/editUserDialog";
import UserDetailDialog from "../components/userDetailDialog";
import { UserService } from "../user";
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

export async function action({ request }: Route.ActionArgs) {
  const user = await requireAuth({ request });

  if (!userIsSuperAdmin(user)) {
    return data({ errors: { general: "Access denied" } }, { status: 403 });
  }

  const { intent, payload = {} } = await request.json();

  switch (intent) {
    case "ASSIGN_SUPER_ADMIN": {
      const { targetUserId, reason } = payload;

      if (!targetUserId || typeof targetUserId !== "string") {
        return data(
          { errors: { general: "Invalid request" } },
          { status: 400 },
        );
      }

      if (typeof reason !== "string" || !reason.trim()) {
        return data(
          { errors: { reason: "Reason is required" } },
          { status: 400 },
        );
      }

      let targetUser;
      try {
        targetUser = await UserService.findById(targetUserId);
      } catch {
        return data({ errors: { general: "User not found" } }, { status: 400 });
      }

      if (!targetUser) {
        return data({ errors: { general: "User not found" } }, { status: 400 });
      }

      if (
        !UserManagementAuthorization.canAssignSuperAdminToUser({
          target: targetUser,
          performer: user,
        })
      ) {
        return data(
          { errors: { general: "Cannot perform this action" } },
          { status: 400 },
        );
      }

      try {
        await UserService.assignSuperAdminRole({
          targetUser,
          performedByUser: user,
          reason: reason.trim(),
        });
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Unknown error";
        return data({ errors: { general: errorMessage } }, { status: 500 });
      }

      return data({ success: true, intent: "ASSIGN_SUPER_ADMIN" });
    }

    case "REVOKE_SUPER_ADMIN": {
      const { targetUserId, reason } = payload;

      if (!targetUserId || typeof targetUserId !== "string") {
        return data(
          { errors: { general: "Invalid request" } },
          { status: 400 },
        );
      }

      if (typeof reason !== "string" || !reason.trim()) {
        return data(
          { errors: { reason: "Reason is required" } },
          { status: 400 },
        );
      }

      let targetUser;
      try {
        targetUser = await UserService.findById(targetUserId);
      } catch {
        return data({ errors: { general: "User not found" } }, { status: 400 });
      }

      if (!targetUser) {
        return data({ errors: { general: "User not found" } }, { status: 400 });
      }

      if (
        !UserManagementAuthorization.canRevokeSuperAdminFromUser({
          target: targetUser,
          performer: user,
        })
      ) {
        return data(
          { errors: { general: "Cannot perform this action" } },
          { status: 400 },
        );
      }

      try {
        await UserService.revokeSuperAdminRole({
          targetUser,
          performedByUser: user,
          reason: reason.trim(),
        });
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Unknown error";
        return data({ errors: { general: errorMessage } }, { status: 500 });
      }

      return data({ success: true, intent: "REVOKE_SUPER_ADMIN" });
    }

    case "UPDATE_USER": {
      const { targetUserId, name, email } = payload;

      if (!targetUserId || typeof targetUserId !== "string") {
        return data(
          { errors: { general: "Invalid request" } },
          { status: 400 },
        );
      }

      if (!UserManagementAuthorization.canUpdate(user)) {
        return data(
          { errors: { general: "Cannot perform this action" } },
          { status: 403 },
        );
      }

      const trimmedName = typeof name === "string" ? name.trim() : "";
      const trimmedEmail = typeof email === "string" ? email.trim() : "";

      if (!trimmedEmail) {
        return data(
          { errors: { email: "Email is required" } },
          { status: 400 },
        );
      }

      let targetUser;
      try {
        targetUser = await UserService.findById(targetUserId);
      } catch {
        return data({ errors: { general: "User not found" } }, { status: 400 });
      }

      if (!targetUser) {
        return data({ errors: { general: "User not found" } }, { status: 400 });
      }

      if (trimmedEmail) {
        const existingByEmail = await UserService.findOne({
          email: trimmedEmail,
          _id: { $ne: targetUserId },
        });
        if (existingByEmail) {
          return data(
            { errors: { email: "Email is already in use" } },
            { status: 400 },
          );
        }
      }

      try {
        await UserService.updateById(targetUserId, {
          name: trimmedName,
          email: trimmedEmail,
        } as Partial<User>);
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Unknown error";
        return data({ errors: { general: errorMessage } }, { status: 500 });
      }

      return data({ success: true, intent: "UPDATE_USER" });
    }

    default:
      return data({ errors: { general: "Invalid intent" } }, { status: 400 });
  }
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
