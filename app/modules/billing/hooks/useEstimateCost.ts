import { useMutation } from "@tanstack/react-query";
import debounce from "lodash/debounce.js";
import { useEffect, useMemo, useState } from "react";
import requestApi from "~/modules/cache/helpers/requestApi";
import type {
  EstimationResult,
  RunDefinition,
} from "~/modules/runSets/runSets.types";
import type { CostEstimateInput } from "../billing.types";

const DEBOUNCE_MS = 300;

interface UseEstimateCostInput {
  projectId: string;
  definitions: RunDefinition[];
  sessionIds: string[];
  shouldRunVerification: boolean;
}

interface UseEstimateCostResult {
  estimation: EstimationResult;
  balance: number;
  isEstimating: boolean;
}

type CostEstimate = EstimationResult & { balance: number };

const EMPTY: EstimationResult = { estimatedCost: 0, estimatedTimeSeconds: 0 };

export default function useEstimateCost(
  input: UseEstimateCostInput,
): UseEstimateCostResult {
  const [costEstimate, setCostEstimate] = useState<CostEstimate | null>(null);

  const estimateMutation = useMutation({
    mutationFn: (data: CostEstimateInput) =>
      requestApi<{ data: CostEstimate }>({
        api: "/api/billing/cost-estimates",
        method: "POST",
        data,
      }),
  });
  const { mutate } = estimateMutation;

  const hasInputs = input.definitions.length > 0 && input.sessionIds.length > 0;

  const serialized = useMemo(
    () =>
      hasInputs
        ? JSON.stringify({
            projectId: input.projectId,
            definitions: input.definitions,
            sessionIds: input.sessionIds,
            shouldRunVerification: input.shouldRunVerification,
          })
        : null,
    [
      hasInputs,
      input.projectId,
      input.definitions,
      input.sessionIds,
      input.shouldRunVerification,
    ],
  );

  const submitEstimate = useMemo(
    () =>
      debounce((payload: string) => {
        // Callbacks passed to mutate only fire for the latest call, so a slow
        // earlier estimate can't overwrite a newer one.
        mutate(JSON.parse(payload), {
          onSuccess: ({ data }) => setCostEstimate(data),
        });
      }, DEBOUNCE_MS),
    [mutate],
  );

  useEffect(() => {
    if (!serialized) return;
    submitEstimate(serialized);
    return () => submitEstimate.cancel();
  }, [serialized, submitEstimate]);

  const estimation = useMemo(
    () =>
      costEstimate
        ? {
            estimatedCost: costEstimate.estimatedCost,
            estimatedTimeSeconds: costEstimate.estimatedTimeSeconds,
          }
        : EMPTY,
    [costEstimate],
  );

  if (!hasInputs) {
    return { estimation: EMPTY, balance: 0, isEstimating: false };
  }

  return {
    estimation,
    balance: costEstimate?.balance ?? 0,
    isEstimating: estimateMutation.isPending,
  };
}
