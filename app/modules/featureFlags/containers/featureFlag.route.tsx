import { useMutation, useQueryClient } from "@tanstack/react-query";
import { data, redirect } from "react-router";
import { toast } from "sonner";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import SystemAdminAuthorization from "~/modules/authorization/systemAdminAuthorization";
import requestApi from "~/modules/cache/helpers/requestApi";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog from "~/modules/dialogs/addDialog";
import getQueue from "~/modules/queues/helpers/getQueue";
import { UserService } from "~/modules/users/user";
import ConfirmRemoveUserFromFeatureFlagDialog from "../components/confirmRemoveUserFromFeatureFlagDialog";
import DeleteFeatureFlagDialog from "../components/deleteFeatureFlagDialog";
import FeatureFlag from "../components/featureFlag";
import { FeatureFlagService } from "../featureFlag";
import { featureFlagsUrl } from "../helpers/featureFlagUrls";
import type { Route } from "./+types/featureFlag.route";
import AddUsersToFeatureFlagDialogContainer from "./addUsersToFeatureFlagDialog.container";

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireAuth({ request });
  if (!SystemAdminAuthorization.FeatureFlags.canManage(user)) {
    return redirect("/");
  }

  const featureFlag = await FeatureFlagService.findById(params.id);
  if (!featureFlag) {
    return redirect(featureFlagsUrl());
  }

  return {};
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireAuth({ request });
  if (!SystemAdminAuthorization.FeatureFlags.canManage(user)) {
    return data({ errors: { general: "Access denied" } }, { status: 403 });
  }

  const { intent, payload = {} } = await request.json();
  const { userIds, userId } = payload;

  switch (intent) {
    case "ADD_USERS_TO_FEATURE_FLAG": {
      if (!Array.isArray(userIds) || userIds.length === 0) {
        return data(
          { errors: { general: "No users provided" } },
          { status: 400 },
        );
      }

      const featureFlag = await FeatureFlagService.findById(params.id);
      if (!featureFlag) {
        return data(
          { errors: { general: "Feature flag not found" } },
          { status: 404 },
        );
      }

      for (const id of userIds) {
        await UserService.addFeatureFlag(id, featureFlag.name);
      }

      return data({ success: true, intent: "ADD_USERS_TO_FEATURE_FLAG" });
    }

    case "REMOVE_USER_FROM_FEATURE_FLAG": {
      if (!userId || typeof userId !== "string") {
        return data(
          { errors: { general: "User ID is required" } },
          { status: 400 },
        );
      }

      const featureFlag = await FeatureFlagService.findById(params.id);
      if (!featureFlag) {
        return data(
          { errors: { general: "Feature flag not found" } },
          { status: 404 },
        );
      }

      await UserService.removeFeatureFlagFromUser(userId, featureFlag.name);
      return data({ success: true, intent: "REMOVE_USER_FROM_FEATURE_FLAG" });
    }

    case "DELETE_FEATURE_FLAG": {
      const featureFlag = await FeatureFlagService.findById(params.id);
      if (!featureFlag) {
        return redirect(featureFlagsUrl());
      }

      await FeatureFlagService.deleteById(params.id);

      const queue = getQueue("general");
      await queue.add(
        "REMOVE_FEATURE_FLAG",
        { featureFlagName: featureFlag.name, featureFlagId: params.id },
        {
          attempts: 3,
          backoff: {
            type: "exponential",
            delay: 1000,
          },
        },
      );

      return data({ success: true, intent: "DELETE_FEATURE_FLAG" });
    }

    default:
      return data({ errors: { general: "Invalid intent" } }, { status: 400 });
  }
}

export default function FeatureFlagRoute({ params }: Route.ComponentProps) {
  const featureFlagApi = `/api/feature-flags/${params.id}`;
  const featureFlag = useCache({ api: featureFlagApi });
  const users = useCache({ api: `${featureFlagApi}/users` });
  const queryClient = useQueryClient();
  const refreshUser = () =>
    queryClient.invalidateQueries({ queryKey: ["/api/authentication"] });

  const deleteFeatureFlagMutation = useMutation({
    mutationFn: () => requestApi({ api: featureFlagApi, method: "DELETE" }),
    onSuccess: () => {
      toast.success("Feature flag deleted");
      window.location.href = featureFlagsUrl();
    },
    onError: (error) => toast.error(error.message),
  });

  if (!featureFlag.data) return null;

  const openAddUsersDialog = () => {
    addDialog(
      <AddUsersToFeatureFlagDialogContainer
        featureFlagId={params.id}
        onAddUsersClicked={submitAddUsers}
        isSubmitting={users.isMutating}
      />,
    );
  };

  const submitAddUsers = (userIds: string[]) => {
    users.mutate(
      { method: "POST", data: { userIds } },
      {
        onSuccess: () => {
          toast.success("Users added to feature flag");
          addDialog(null);
          refreshUser();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const openConfirmRemoveUserDialog = (userId: string) => {
    addDialog(
      <ConfirmRemoveUserFromFeatureFlagDialog
        onConfirm={() => submitRemoveUserFromFeatureFlag(userId)}
      />,
    );
  };

  const submitRemoveUserFromFeatureFlag = (userId: string) => {
    users.mutate(
      { api: `${featureFlagApi}/users/${userId}`, method: "DELETE" },
      {
        onSuccess: () => {
          toast.success("User removed from feature flag");
          refreshUser();
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  const openDeleteFeatureFlagDialog = () => {
    addDialog(
      <DeleteFeatureFlagDialog
        featureFlag={featureFlag.data}
        onDeleteFeatureFlagClicked={submitDeleteFeatureFlag}
        isSubmitting={deleteFeatureFlagMutation.isPending}
      />,
    );
  };

  const submitDeleteFeatureFlag = () => {
    deleteFeatureFlagMutation.mutate();
  };

  return (
    <FeatureFlag
      featureFlag={featureFlag.data}
      users={users.data ?? []}
      onAddUsersClicked={openAddUsersDialog}
      onRemoveUserFromFeatureFlagClicked={openConfirmRemoveUserDialog}
      onDeleteFeatureFlagClicked={openDeleteFeatureFlagDialog}
    />
  );
}
