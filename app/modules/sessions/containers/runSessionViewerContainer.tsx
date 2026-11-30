import { useMutation } from "@tanstack/react-query";
import cloneDeep from "lodash/cloneDeep";
import find from "lodash/find";
import findIndex from "lodash/findIndex";
import remove from "lodash/remove";
import { useEffect, useState } from "react";
import { useLocation, useNavigate, useRevalidator } from "react-router";
import { toast } from "sonner";
import requestApi from "~/modules/cache/helpers/requestApi";
import type { Run, RunSession } from "~/modules/runs/runs.types";
import RunSessionViewer from "../components/runSessionViewer";
import getSessionVerificationChanges from "../helpers/getSessionVerificationChanges";
import markUtterancesByAnnotationFilters from "../helpers/markUtterancesByAnnotationFilters";
import type {
  Annotation,
  AnnotationFilter,
  AnnotationFilterSettings,
  SessionFile,
} from "../sessions.types";

export default function RunSessionViewerContainer({
  run,
  session,
  sessionFile,
}: {
  run: Run;
  session: RunSession;
  sessionFile: SessionFile;
}) {
  const { hash } = useLocation();
  const navigate = useNavigate();

  const [shouldShowVerificationDetails, setShowVerificationDetails] =
    useState(false);

  const [annotationFilters, setAnnotationFilters] = useState<
    AnnotationFilter[]
  >([]);

  const [annotationFilterSettings, setAnnotationFilterSettings] =
    useState<AnnotationFilterSettings>({
      previousContextCount: 0,
      nextContextCount: 0,
    });

  const revalidator = useRevalidator();

  const utteranceCount = sessionFile.transcript.length;
  const annotatedUtteranceCount = sessionFile.transcript.filter(
    (u) => u.annotations && u.annotations.length > 0,
  ).length;
  const annotatedUtterances = sessionFile.transcript.filter(
    (u) => u.annotations && u.annotations.length > 0,
  );

  markUtterancesByAnnotationFilters({
    transcript: sessionFile.transcript,
    annotationFilters,
    previousContextCount: annotationFilterSettings.previousContextCount,
    nextContextCount: annotationFilterSettings.nextContextCount,
  });

  const filteredAnnotatedUtterances =
    annotationFilters.length > 0
      ? annotatedUtterances.filter((u) => u.isFiltered)
      : annotatedUtterances;
  const filteredAnnotatedUtteranceCount = filteredAnnotatedUtterances.length;

  const verificationChanges = getSessionVerificationChanges(run, sessionFile);

  const removedAnnotationUtteranceIds = new Set(
    verificationChanges?.removed.map((a) => a._id) ?? [],
  );

  const hashUtteranceId = hash
    ? hash.replace("#session-viewer-utterance-", "")
    : null;
  const visibleAnnotatedUtterances =
    annotationFilters.length > 0
      ? annotatedUtterances.filter((u) => u.isFiltered || u.isNeighbourFiltered)
      : annotatedUtterances;
  const hashUtteranceIndex = hashUtteranceId
    ? findIndex(filteredAnnotatedUtterances, { _id: hashUtteranceId })
    : -1;
  const isHashUtteranceVisible = hashUtteranceId
    ? findIndex(visibleAnnotatedUtterances, { _id: hashUtteranceId }) !== -1
    : false;
  const selectedUtteranceId =
    isHashUtteranceVisible ||
    (hashUtteranceId !== null &&
      removedAnnotationUtteranceIds.has(hashUtteranceId))
      ? hashUtteranceId
      : null;
  const selectedUtteranceIndex =
    hashUtteranceIndex !== -1 ? hashUtteranceIndex : null;

  const navigateToUtterance = (utteranceId: string) => {
    navigate(`#session-viewer-utterance-${utteranceId}`, { replace: true });
  };

  const onUtteranceClicked = (utteranceId: string) => {
    const newIndex = findIndex(visibleAnnotatedUtterances, {
      _id: utteranceId,
    });
    if (newIndex !== -1 || removedAnnotationUtteranceIds.has(utteranceId)) {
      navigateToUtterance(utteranceId);
    }
  };

  const onPreviousAnnotationClicked = () => {
    if (selectedUtteranceIndex !== null && selectedUtteranceIndex > 0) {
      navigateToUtterance(
        filteredAnnotatedUtterances[selectedUtteranceIndex - 1]._id,
      );
    }
  };

  const onNextAnnotationClicked = () => {
    if (selectedUtteranceIndex === null) {
      if (filteredAnnotatedUtterances.length > 0) {
        navigateToUtterance(filteredAnnotatedUtterances[0]._id);
      }
      return;
    }
    if (selectedUtteranceIndex < filteredAnnotatedUtterances.length - 1) {
      navigateToUtterance(
        filteredAnnotatedUtterances[selectedUtteranceIndex + 1]._id,
      );
    }
  };

  const submitAnnotationUpdate = ({
    utteranceId,
    annotationIndex,
    data,
  }: {
    utteranceId: string;
    annotationIndex: number;
    data: Pick<Annotation, "markedAs" | "votingReason">;
  }) =>
    requestApi({
      api: `/api/annotations/${run._id}/${session.sessionId}/${utteranceId}/${annotationIndex}`,
      method: "PUT",
      data,
    });

  const voteMutation = useMutation({
    mutationFn: submitAnnotationUpdate,
    onSuccess: () => revalidator.revalidate(),
    onError: (error) => toast.error(error.message),
  });

  const reasonMutation = useMutation({
    mutationFn: submitAnnotationUpdate,
    onSuccess: () => revalidator.revalidate(),
    onError: (error) => toast.error(error.message),
  });

  const onDownVoteClicked = (utteranceId: string, annotationIndex: number) => {
    voteMutation.mutate({
      utteranceId,
      annotationIndex,
      data: { markedAs: "DOWN_VOTED" },
    });
  };

  const onUpVoteClicked = (utteranceId: string, annotationIndex: number) => {
    voteMutation.mutate({
      utteranceId,
      annotationIndex,
      data: { markedAs: "UP_VOTED" },
    });
  };

  const onSaveVotingReason = (
    utteranceId: string,
    annotationIndex: number,
    reason: string,
  ) => {
    reasonMutation.mutate({
      utteranceId,
      annotationIndex,
      data: { votingReason: reason },
    });
  };

  const isVoting = voteMutation.isPending;
  const isSavingReason = reasonMutation.isPending;

  useEffect(() => {
    if (selectedUtteranceId) {
      const element = document.getElementById(
        `session-viewer-utterance-${selectedUtteranceId}`,
      );
      if (element) {
        element.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    } else {
      const container = document.getElementById(
        "session-viewer-scroll-container",
      );
      if (container) container.scrollTo({ top: 0, behavior: "smooth" });
    }
  }, [selectedUtteranceId]);

  let selectedUtteranceAnnotations: Annotation[] = [];

  if (selectedUtteranceId) {
    const selectedUtterance = find(sessionFile.transcript, {
      _id: selectedUtteranceId,
    });
    if (selectedUtterance) {
      selectedUtteranceAnnotations = selectedUtterance.annotations || [];
    }
  }
  const removedAnnotationsForSelectedUtterance = selectedUtteranceId
    ? (verificationChanges?.removed.filter(
        (a) => a._id === selectedUtteranceId,
      ) ?? [])
    : [];

  const onJumpToFirstAnnotation = () => {
    if (filteredAnnotatedUtterances.length > 0) {
      navigateToUtterance(filteredAnnotatedUtterances[0]._id);
    }
  };

  const onAddAnnotationFilter = (annotationFilter: AnnotationFilter) => {
    const clonedAnnotationFilters = cloneDeep(annotationFilters);
    if (!find(annotationFilters, annotationFilter)) {
      clonedAnnotationFilters.push(annotationFilter);
    }
    setAnnotationFilters(clonedAnnotationFilters);
  };

  const onRemoveAnnotationFilter = (annotationFilter: AnnotationFilter) => {
    const clonedAnnotationFilters = cloneDeep(annotationFilters);
    remove(clonedAnnotationFilters, annotationFilter);
    setAnnotationFilters(clonedAnnotationFilters);
  };

  const onRemoveFiltersClicked = () => {
    setAnnotationFilters([]);
  };

  const onAnnotationFilterSettingsChanged = (
    annotationFilterSettings: AnnotationFilterSettings,
  ) => {
    setAnnotationFilterSettings(annotationFilterSettings);
  };

  return (
    <RunSessionViewer
      session={session}
      sessionFile={sessionFile}
      selectedUtteranceId={selectedUtteranceId}
      selectedUtteranceAnnotations={selectedUtteranceAnnotations}
      removedAnnotations={removedAnnotationsForSelectedUtterance}
      isVoting={isVoting}
      utteranceCount={utteranceCount}
      annotatedUtteranceCount={annotatedUtteranceCount}
      filteredAnnotatedUtteranceCount={filteredAnnotatedUtteranceCount}
      selectedUtteranceIndex={selectedUtteranceIndex}
      run={run}
      annotationFilters={annotationFilters}
      annotationFilterSettings={annotationFilterSettings}
      shouldShowVerificationDetails={shouldShowVerificationDetails}
      onToggleVerificationDetails={() => setShowVerificationDetails((v) => !v)}
      onUtteranceClicked={onUtteranceClicked}
      onPreviousAnnotationClicked={onPreviousAnnotationClicked}
      onNextAnnotationClicked={onNextAnnotationClicked}
      onJumpToFirstAnnotation={onJumpToFirstAnnotation}
      onDownVoteClicked={onDownVoteClicked}
      onUpVoteClicked={onUpVoteClicked}
      onSaveVotingReason={onSaveVotingReason}
      isSavingReason={isSavingReason}
      onAddAnnotationFilter={onAddAnnotationFilter}
      onRemoveAnnotationFilter={onRemoveAnnotationFilter}
      onRemoveFiltersClicked={onRemoveFiltersClicked}
      onAnnotationFilterSettingsChanged={onAnnotationFilterSettingsChanged}
    />
  );
}
