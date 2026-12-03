import { redirect, useMatch } from "react-router";
import { toast } from "sonner";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import SystemAdminAuthorization from "~/modules/authorization/systemAdminAuthorization";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog from "~/modules/dialogs/addDialog";
import CreateFeatureFlagDialog from "../components/createFeatureFlagDialog";
import FeatureFlags from "../components/featureFlags";
import { featureFlagsUrl } from "../helpers/featureFlagUrls";
import type { Route } from "./+types/featureFlags.route";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireAuth({ request });
  if (!SystemAdminAuthorization.FeatureFlags.canManage(user)) {
    return redirect("/");
  }
  return {};
}

export function HydrateFallback() {
  return <div>Loading...</div>;
}

export default function FeatureFlagsRoute() {
  const featureFlags = useCache({ api: "/api/feature-flags" });
  const match = useMatch(featureFlagsUrl());
  const featureFlagMatch = useMatch(`${featureFlagsUrl()}/:id`);
  const featureFlagId = featureFlagMatch?.params.id;

  const featureFlag = useCache({
    api: `/api/feature-flags/${featureFlagId}`,
    enabled: !!featureFlagId,
  });

  const breadcrumbs = match
    ? [{ text: "Feature flags" }]
    : [
        { text: "Feature flags", link: featureFlagsUrl() },
        { text: featureFlag.data?.name },
      ];

  const openCreateFeatureFlagDialog = () => {
    addDialog(
      <CreateFeatureFlagDialog
        onCreateFeatureFlagClicked={submitCreateFeatureFlag}
        isSubmitting={featureFlags.isMutating}
      />,
    );
  };

  const submitCreateFeatureFlag = ({ name }: { name: string }) => {
    featureFlags.mutate(
      { method: "POST", data: { name } },
      {
        onSuccess: () => {
          toast.success("Feature flag created");
          addDialog(null);
        },
        onError: (error) => toast.error(error.message),
      },
    );
  };

  return (
    <FeatureFlags
      featureFlags={featureFlags.data ?? []}
      breadcrumbs={breadcrumbs}
      onCreateFeatureFlagButtonClicked={openCreateFeatureFlagDialog}
    />
  );
}
