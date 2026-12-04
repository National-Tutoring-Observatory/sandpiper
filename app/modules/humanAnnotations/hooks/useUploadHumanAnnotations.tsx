import { useMutation } from "@tanstack/react-query";
import { useRef } from "react";
import { useRevalidator } from "react-router";
import { toast } from "sonner";
import requestApi from "~/modules/cache/helpers/requestApi";
import addDialog from "~/modules/dialogs/addDialog";
import UploadHumanAnnotationsDialog from "../components/uploadHumanAnnotationsDialog";
import type { AnnotationCsvMeta } from "../helpers/extractAnnotationCsvMeta";

interface UseUploadHumanAnnotationsOptions {
  runSetId: string;
}

export function useUploadHumanAnnotations({
  runSetId,
}: UseUploadHumanAnnotationsOptions) {
  const toastId = useRef<string | number | null>(null);
  const { revalidate } = useRevalidator();

  const dismissLoadingToast = () => {
    if (toastId.current) {
      toast.dismiss(toastId.current);
      toastId.current = null;
    }
  };

  const uploadMutation = useMutation({
    mutationFn: (formData: FormData) =>
      requestApi({
        api: `/api/run-sets/${runSetId}/human-annotations`,
        method: "POST",
        data: formData,
      }),
    onSuccess: () => {
      dismissLoadingToast();
      toast.success("Human annotations uploaded. Processing has started.");
      addDialog(null);
      revalidate();
    },
    onError: (error) => {
      dismissLoadingToast();
      toast.error(error.message || "Failed to upload annotations");
    },
  });

  const submitUpload = (file: File, meta: AnnotationCsvMeta) => {
    const formData = new FormData();
    formData.append(
      "body",
      JSON.stringify({
        headers: meta.headers,
        annotators: meta.annotators,
        sessionIds: meta.sessionIds,
      }),
    );
    formData.append("files", file);

    toastId.current = toast.loading("Uploading human annotations...");

    uploadMutation.mutate(formData);
  };

  const openUploadHumanAnnotationsDialog = () => {
    addDialog(
      <UploadHumanAnnotationsDialog
        runSetId={runSetId}
        onUploadClicked={submitUpload}
      />,
    );
  };

  return {
    openUploadHumanAnnotationsDialog,
    isUploading: uploadMutation.isPending,
  };
}
