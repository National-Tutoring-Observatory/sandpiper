import { Button } from "@/components/ui/button";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMutation } from "@tanstack/react-query";
import { useState } from "react";
import { useDropzone } from "react-dropzone";
import requestApi from "~/modules/cache/helpers/requestApi";
import extractAnnotationCsvMeta, {
  type AnnotationCsvMeta,
} from "../helpers/extractAnnotationCsvMeta";
import type { AnalysisResult } from "../humanAnnotations.types";
import PreviewCsvStep from "./previewCsvStep";
import SelectCsvStep from "./selectCsvStep";

const UploadHumanAnnotationsDialog = ({
  runSetId,
  onUploadClicked,
}: {
  runSetId: string;
  onUploadClicked: (file: File, meta: AnnotationCsvMeta) => void;
}) => {
  const [step, setStep] = useState<"SELECT" | "PREVIEW">("SELECT");
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [csvMeta, setCsvMeta] = useState<AnnotationCsvMeta | null>(null);
  const analyzeMutation = useMutation({
    mutationFn: (data: { headers: string[]; sessionIds: string[] }) =>
      requestApi<{ data: AnalysisResult }>({
        api: `/api/run-sets/${runSetId}/human-annotations/analysis`,
        method: "POST",
        data,
      }),
  });

  const analysisResult = analyzeMutation.data?.data ?? null;
  const isAnalyzing = analyzeMutation.isPending;

  const onDrop = async (files: File[]) => {
    const file = files[0];
    if (!file) return;

    setCsvFile(file);
    const text = await file.text();
    const meta = extractAnnotationCsvMeta(text);
    setCsvMeta(meta);

    analyzeMutation.mutate({
      headers: meta.headers,
      sessionIds: meta.sessionIds,
    });

    setStep("PREVIEW");
  };

  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: { "text/csv": [".csv"] },
    onDrop,
    multiple: false,
  });

  return (
    <DialogContent className="max-w-2xl">
      <DialogHeader>
        <DialogTitle>Upload Human Annotations</DialogTitle>
        <DialogDescription>
          {step === "SELECT"
            ? "Upload a CSV file containing human-coded annotations. Each annotator in the file will create a separate run. You are responsible for de-identifying the file before you upload it."
            : "Review the analysis below before uploading."}
        </DialogDescription>
      </DialogHeader>
      {step === "SELECT" ? (
        <SelectCsvStep
          getRootProps={getRootProps}
          getInputProps={getInputProps}
          isDragActive={isDragActive}
        />
      ) : (
        <PreviewCsvStep
          fileName={csvFile?.name ?? ""}
          isAnalyzing={isAnalyzing}
          analysisResult={analysisResult}
        />
      )}
      <DialogFooter>
        {step === "PREVIEW" && (
          <Button variant="secondary" onClick={() => setStep("SELECT")}>
            Back
          </Button>
        )}
        {step === "SELECT" ? (
          <DialogClose asChild>
            <Button variant="secondary">Cancel</Button>
          </DialogClose>
        ) : (
          <DialogClose asChild>
            <Button
              disabled={
                isAnalyzing ||
                !analysisResult ||
                analysisResult.matchedSessions.length === 0 ||
                analysisResult.missingSessionNames.length > 0
              }
              onClick={() => {
                if (csvFile && csvMeta) {
                  onUploadClicked(csvFile, csvMeta);
                }
              }}
            >
              Upload & Process
            </Button>
          </DialogClose>
        )}
      </DialogFooter>
    </DialogContent>
  );
};

export default UploadHumanAnnotationsDialog;
