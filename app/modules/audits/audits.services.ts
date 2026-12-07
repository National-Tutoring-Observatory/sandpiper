import buildQueryFromParams from "~/modules/app/helpers/buildQueryFromParams";
import { userIsSuperAdmin } from "~/modules/authorization/helpers/superAdmin";
import type { ControllerContext } from "../api/api.types";
import { AuditService } from "./audit";
import type { GetAuditsInput } from "./audit.types";

export async function getAudits(
  {
    currentPage = 1,
    searchValue,
    sort = "-createdAt",
    actions,
  }: GetAuditsInput,
  { user }: ControllerContext,
) {
  if (!user) {
    throw { statusCode: 401, message: "Authentication required" };
  }
  if (!userIsSuperAdmin(user)) {
    throw { statusCode: 403, message: "Access denied" };
  }

  const query = buildQueryFromParams({
    match: actions ? { action: { $in: actions } } : {},
    queryParams: { currentPage, searchValue, sort },
    searchableFields: [
      "performedByUsername",
      "context.targetUsername",
      "context.reason",
    ],
    sortableFields: ["createdAt"],
  });

  const { data, count, totalPages } = await AuditService.paginate(query);
  return { data, count, currentPage, totalPages };
}
