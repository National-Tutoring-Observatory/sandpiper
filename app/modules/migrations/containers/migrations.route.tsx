import { redirect } from "react-router";
import { toast } from "sonner";
import useHandleSockets from "~/modules/app/hooks/useHandleSockets";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import SystemAdminAuthorization from "~/modules/authorization/systemAdminAuthorization";
import useCache from "~/modules/cache/hooks/useCache";
import Migrations from "../components/migrations";
import type { Route } from "./+types/migrations.route";

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireAuth({ request });
  if (!SystemAdminAuthorization.Migrations.canManage(user)) {
    return redirect("/");
  }

  return {};
}

export default function MigrationsRoute() {
  const migrations = useCache({ api: "/api/migrations" });
  const refetchMigrations = migrations.fetch;

  useHandleSockets({
    event: "migration:update",
    matches: [{}],
    callback: () => {
      refetchMigrations();
    },
  });

  const onRunMigration = (migrationId: string) => {
    migrations.mutate(
      { api: `/api/migrations/${migrationId}/runs`, method: "POST" },
      {
        onError: (error) => {
          toast.error(error.message || "Failed to run migration");
        },
      },
    );
  };

  const breadcrumbs = [{ text: "Migrations" }];

  return (
    <Migrations
      migrations={migrations.data ?? []}
      breadcrumbs={breadcrumbs}
      onRunMigration={onRunMigration}
    />
  );
}
