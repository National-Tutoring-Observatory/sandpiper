import SystemAdminAuthorization from "~/modules/authorization/systemAdminAuthorization";
import getQueue from "~/modules/queues/helpers/getQueue";
import type { ControllerContext } from "../api/api.types";
import { MigrationService } from "./migration";
import { getAllMigrations } from "./registry";

function checkCanManage({ user }: ControllerContext) {
  if (!user) {
    throw { statusCode: 401, message: "Authentication required" };
  }
  if (!SystemAdminAuthorization.Migrations.canManage(user)) {
    throw { statusCode: 403, message: "Access denied" };
  }
  return user;
}

export async function getMigrations(context: ControllerContext) {
  checkCanManage(context);
  return { data: await MigrationService.allWithStatus() };
}

export async function runMigration(
  { migrationId }: { migrationId: string },
  context: ControllerContext,
) {
  const user = checkCanManage(context);

  const migrations = await getAllMigrations();
  if (!migrations.some((migration) => migration.id === migrationId)) {
    throw { statusCode: 404, message: "Migration not found" };
  }

  await getQueue("general").add("RUN_MIGRATION", {
    migrationId,
    userId: user._id,
    props: {
      event: "migration:update",
      task: migrationId,
    },
  });

  return { data: { success: true } };
}
