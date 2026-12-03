import { useEffect } from "react";
import { redirect, useSearchParams } from "react-router";

import { toast } from "sonner";
import { useSearchQueryParams } from "~/modules/app/hooks/useSearchQueryParams";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import BillingAuthorization from "~/modules/billing/authorization";
import type { getTeamBilling } from "~/modules/billing/billing.services";
import type { SpendGranularity } from "~/modules/billing/billingAnalytics.types";
import AddCreditsDialog from "~/modules/billing/components/addCreditsDialog";
import AssignBillingPlanDialog from "~/modules/billing/components/assignBillingPlanDialog";
import TopUpDialog from "~/modules/billing/components/topUpDialog";
import SetBillingUserDialogContainer from "~/modules/billing/containers/setBillingUserDialog.container";
import isBillingEnabled from "~/modules/billing/helpers/isBillingEnabled.server";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog, { closeDialog } from "~/modules/dialogs/addDialog";
import TeamAuthorization from "../authorization";
import TeamBilling from "../components/teamBilling";
import { adminTeamsUrl } from "../helpers/teamUrls";
import { TeamService } from "../team";
import type { Route } from "./+types/teamBilling.route";

type TeamBillingData = Awaited<ReturnType<typeof getTeamBilling>>["data"];

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireAuth({ request });

  if (!TeamAuthorization.canView(user, params.teamId)) {
    return redirect("/");
  }

  const team = await TeamService.findById(params.teamId);
  if (!team) return redirect(adminTeamsUrl());

  if (!BillingAuthorization.canViewBilling(user, team, isBillingEnabled())) {
    return redirect(`/teams/${params.teamId}/users`);
  }

  return {};
}

const SPEND_GRANULARITIES: SpendGranularity[] = ["day", "week", "month"];

export default function TeamBillingRoute({ params }: Route.ComponentProps) {
  const { teamId } = params;
  const [searchParams, setSearchParams] = useSearchParams();

  const {
    searchValue: creditsSearchValue,
    setSearchValue: setCreditsSearchValue,
    currentPage: creditsCurrentPage,
    setCurrentPage: setCreditsCurrentPage,
    isSyncing: isCreditsSyncing,
  } = useSearchQueryParams(
    {
      searchValue: "",
      currentPage: 1,
      sortValue: "-createdAt",
      filters: {},
    },
    { paramPrefix: "credits" },
  );

  const {
    currentPage: userCostsCurrentPage,
    setCurrentPage: setUserCostsCurrentPage,
    sortValue: userCostsSortValue,
    setSortValue: setUserCostsSortValue,
    isSyncing: isUserCostsSyncing,
  } = useSearchQueryParams(
    {
      searchValue: "",
      currentPage: 1,
      sortValue: "-totalBilledCosts",
      filters: {},
    },
    { paramPrefix: "userCosts" },
  );

  const rawSpendGranularity = searchParams.get("spendGranularity");
  const spendGranularity: SpendGranularity = SPEND_GRANULARITIES.includes(
    rawSpendGranularity as SpendGranularity,
  )
    ? (rawSpendGranularity as SpendGranularity)
    : "month";

  const teamBilling = useCache({
    api: `/api/teams/${teamId}/billing`,
    query: {
      creditsCurrentPage,
      creditsSearchValue: searchParams.get("creditsSearchValue") || undefined,
      userCostsCurrentPage,
      userCostsSort: userCostsSortValue || undefined,
      spendGranularity,
    },
  });
  const { fetch: refetchTeamBilling } = teamBilling;

  useEffect(() => {
    if (searchParams.get("topup") !== "success") return;
    toast.success("Credits purchased successfully");
    refetchTeamBilling();
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev.toString());
        next.delete("topup");
        return next;
      },
      { replace: true },
    );
  }, [searchParams, setSearchParams, refetchTeamBilling]);

  if (!teamBilling.data) return null;

  const {
    team,
    balanceSummary,
    credits,
    billingUserInfo,
    billingPlans,
    pendingPlanChange,
    closedPeriods,
    spendAnalytics,
    isBillingEnabled: billingEnabled,
    userCosts,
  } = teamBilling.data as TeamBillingData;

  const setSpendGranularity = (value: SpendGranularity) => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev.toString());
        next.set("spendGranularity", value);
        return next;
      },
      { replace: true },
    );
  };

  const submitBillingChange = (
    path: string,
    data: Record<string, unknown>,
    onSuccess: (response: { data: Record<string, unknown> }) => void,
  ) => {
    teamBilling.mutate(
      { api: `/api/teams/${teamId}/billing/${path}`, method: "POST", data },
      {
        onSuccess,
        onError: (error) => {
          closeDialog();
          toast.error(error.message);
        },
      },
    );
  };

  const submitAddCredits = (amount: number, note: string) => {
    submitBillingChange(
      "credits",
      {
        amount,
        note,
        idempotencyKey: `admin-credit:${globalThis.crypto.randomUUID()}`,
      },
      () => toast.success("Credits added"),
    );
  };

  const openAddCreditsDialog = () => {
    addDialog(<AddCreditsDialog onAddCreditsClicked={submitAddCredits} />);
  };

  const submitAssignPlan = (planId: string) => {
    submitBillingChange("plan", { planId }, () =>
      toast.success("Billing plan assigned"),
    );
  };

  const openAssignPlanDialog = () => {
    addDialog(
      <AssignBillingPlanDialog
        plans={billingPlans}
        currentPlanId={balanceSummary?.plan._id}
        onAssignPlanClicked={submitAssignPlan}
      />,
    );
  };

  const submitSetBillingUser = (userId: string) => {
    submitBillingChange("billing-user", { userId }, () =>
      toast.success("Billing user updated"),
    );
  };

  const submitTopUp = (amount: number) => {
    submitBillingChange("top-ups", { amount }, ({ data }) => {
      window.location.href = data.checkoutUrl as string;
    });
  };

  const openTopUpDialog = () => {
    addDialog(<TopUpDialog onTopUpClicked={submitTopUp} />);
  };

  const openSetBillingUserDialog = () => {
    addDialog(
      <SetBillingUserDialogContainer
        teamId={team._id}
        currentBillingUserId={team.billingUser}
        onSetBillingUserClicked={submitSetBillingUser}
      />,
    );
  };

  return (
    <TeamBilling
      balanceSummary={balanceSummary}
      pendingPlanChange={pendingPlanChange}
      closedPeriods={closedPeriods}
      team={team}
      credits={credits}
      billingUserInfo={billingUserInfo}
      isSubmitting={teamBilling.isMutating}
      isBillingEnabled={billingEnabled}
      creditsSearchValue={creditsSearchValue}
      creditsCurrentPage={creditsCurrentPage}
      isCreditsSyncing={isCreditsSyncing || teamBilling.isFetching}
      spendAnalytics={spendAnalytics}
      spendGranularity={spendGranularity}
      onSpendGranularityChanged={setSpendGranularity}
      onCreditsSearchValueChanged={setCreditsSearchValue}
      onCreditsPaginationChanged={setCreditsCurrentPage}
      onAddCreditsClicked={openAddCreditsDialog}
      onTopUpClicked={openTopUpDialog}
      onAssignPlanClicked={openAssignPlanDialog}
      onSetBillingUserClicked={openSetBillingUserDialog}
      userCosts={userCosts}
      userCostsCurrentPage={userCostsCurrentPage}
      userCostsSortValue={userCostsSortValue}
      isUserCostsSyncing={isUserCostsSyncing || teamBilling.isFetching}
      onUserCostsPaginationChanged={setUserCostsCurrentPage}
      onUserCostsSortValueChanged={setUserCostsSortValue}
    />
  );
}
