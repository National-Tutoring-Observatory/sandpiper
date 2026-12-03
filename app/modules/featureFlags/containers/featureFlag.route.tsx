import { useMutation, useQueryClient } from "@tanstack/react-query";
import { redirect } from "react-router";
import { toast } from "sonner";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import SystemAdminAuthorization from "~/modules/authorization/systemAdminAuthorization";
import requestApi from "~/modules/cache/helpers/requestApi";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog from "~/modules/dialogs/addDialog";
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
