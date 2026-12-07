import filter from "lodash/filter";
import includes from "lodash/includes";
import xor from "lodash/xor";
import { useState } from "react";
import { useFetcher } from "react-router";
import type { Tag } from "~/modules/tags/tags.types";
import UploadFiles from "../components/uploadFiles";
import { SUPPORTED_FILE_TYPES } from "../constants";
import type { FileType } from "../files.types";
import getInstructionsByFileType from "../helpers/getInstructionsByFileType";
import useFileAccumulator from "../hooks/useFileAccumulator";

interface UploadFilesContainerProps {
  isUploading: boolean;
  fileError: string | undefined;
  onUploadFilesClicked: (formData: FormData) => void;
  onUseMtmDatasetClicked: () => void;
}

export default function UploadFilesContainer({
  isUploading,
  fileError,
  onUploadFilesClicked,
  onUseMtmDatasetClicked,
}: UploadFilesContainerProps) {
  const { acceptedFiles, addFiles, removeFile } = useFileAccumulator();
  const [selectedTags, setSelectedTags] = useState<string[]>([]);
  const tagsFetcher = useFetcher({ key: "tagsSelector" });

  const instructionsByType = SUPPORTED_FILE_TYPES.reduce(
    (acc, fileType) => {
      acc[fileType] = getInstructionsByFileType({ fileType });
      return acc;
    },
    {} as Record<FileType, { overview: string; link: string }>,
  );

  const handleUpload = () => {
    const formData = new FormData();
    formData.append("body", JSON.stringify({ tags: selectedTags }));

    acceptedFiles.forEach((file) => {
      formData.append("files", file);
    });

    onUploadFilesClicked(formData);
  };

  const onSelectedTagsToggled = (tagId: string) => {
    setSelectedTags(xor(selectedTags, [tagId]));
  };

  const selectedTagsData: Tag[] = filter(tagsFetcher.data?.tags, (tag: Tag) =>
    includes(selectedTags, tag._id),
  );

  return (
    <UploadFiles
      acceptedFiles={acceptedFiles}
      instructionsByType={instructionsByType}
      isUploading={isUploading}
      onDrop={addFiles}
      onDeleteAcceptedFileClicked={removeFile}
      fileError={fileError}
      onUploadClick={handleUpload}
      onUseMtmDatasetClicked={onUseMtmDatasetClicked}
      selectedTags={selectedTagsData}
      onSelectedTagsToggled={onSelectedTagsToggled}
    />
  );
}
