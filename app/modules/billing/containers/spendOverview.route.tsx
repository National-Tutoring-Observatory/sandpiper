import { redirect, useSearchParams } from "react-router";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import { userIsSuperAdmin } from "~/modules/authorization/helpers/superAdmin";
import useCache from "~/modules/cache/hooks/useCache";
import SpendOverview, { type SpendPeriod } from "../components/spendOverview";

import type { Route } from "./+types/spendOverview.route";

const VALID_PERIODS = new Set<SpendPeriod>(["7d", "30d", "3m"]);

export async function loader({ request }: Route.LoaderArgs) {
  const user = await requireAuth({ request });

  if (!userIsSuperAdmin(user)) {
    return redirect("/");
  }

  return {};
}

export default function SpendOverviewRoute() {
  const [searchParams, setSearchParams] = useSearchParams();

  const rawPeriod = searchParams.get("period");
  const period: SpendPeriod = VALID_PERIODS.has(rawPeriod as SpendPeriod)
    ? (rawPeriod as SpendPeriod)
    : "30d";

  const spendOverview = useCache({
    api: "/api/billing/spend-overview",
    query: { period },
  });

  if (!spendOverview.data) return null;

  const onPeriodChanged = (newPeriod: SpendPeriod) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev.toString());
        next.set("period", newPeriod);
        return next;
      },
      { replace: true },
    );
  };

  return (
    <SpendOverview
      data={spendOverview.data}
      period={period}
      onPeriodChanged={onPeriodChanged}
    />
  );
}
