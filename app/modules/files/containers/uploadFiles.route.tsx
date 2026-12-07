import { Button } from "@/components/ui/button";
import {
  PageHeader,
  PageHeaderLeft,
  PageHeaderRight,
} from "@/components/ui/pageHeader";
import { useMutation } from "@tanstack/react-query";
import { data, Link, redirect, useNavigate } from "react-router";
import { toast } from "sonner";
import trackServerEvent from "~/modules/analytics/helpers/trackServerEvent.server";
import Breadcrumbs from "~/modules/app/components/breadcrumbs";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import type { ApiRequestError } from "~/modules/cache/helpers/requestApi";
import requestApi from "~/modules/cache/helpers/requestApi";
import insertMtmDataset from "~/modules/datasets/services/insertMtmDataset.server";
import { FileService } from "~/modules/files/file";
import ProjectAuthorization from "~/modules/projects/authorization";
import {
  projectFilesUrl,
  projectsUrl,
  projectUrl,
} from "~/modules/projects/helpers/projectUrls";
import { ProjectService } from "~/modules/projects/project";
import { TagService } from "~/modules/tags/tag";
import type { Route } from "./+types/uploadFiles.route";
import UploadFilesContainer from "./uploadFiles.container";

export async function loader({ request, params }: Route.LoaderArgs) {
  const user = await requireAuth({ request });

  const project = await ProjectService.findOne({
    _id: params.projectId,
    team: params.teamId,
  });
  if (!project) return redirect("/");

  if (!ProjectAuthorization.canUpdate(user, project)) {
    return redirect("/");
  }

  if (project.isUploadingFiles || project.isConvertingFiles) {
    return redirect(
      project.hasSetupProject
        ? projectFilesUrl(params.teamId, params.projectId)
        : "/",
    );
  }

  return { project };
}

export async function action({ request, params }: Route.ActionArgs) {
  const user = await requireAuth({ request });

  const project = await ProjectService.findOne({
    _id: params.projectId,
    team: params.teamId,
  });
  if (!project) {
    return data({ errors: { general: "Project not found" } }, { status: 404 });
  }

  if (!ProjectAuthorization.canUpdate(user, project)) {
    return data(
      {
        errors: {
          general:
            "You do not have permission to upload files to this project.",
        },
      },
      { status: 403 },
    );
  }

  if (project.isUploadingFiles || project.isConvertingFiles) {
    return data(
      { errors: { general: "An upload is already in progress." } },
      { status: 409 },
    );
  }

  const contentType = request.headers.get("content-type") || "";

  if (contentType.includes("application/json")) {
    const payload = await request.json();

    if (payload.intent === "INSERT_MTM_DATASET") {
      if (project.hasMtmDataset) {
        return data(
          { errors: { general: "MTM dataset has already been added." } },
          { status: 409 },
        );
      }

      try {
        await ProjectService.updateById(params.projectId, {
          hasSetupProject: true,
        });
        await insertMtmDataset({ projectId: params.projectId });
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : "Unknown error";
        return data(
          {
            errors: {
              general: `MTM dataset insertion failed: ${errorMessage}`,
            },
          },
          { status: 500 },
        );
      }

      trackServerEvent({ name: "mtm_dataset_inserted", userId: user._id });

      return data({ success: true, intent: "INSERT_MTM_DATASET" });
    }

    return data({ errors: { general: "Invalid intent" } }, { status: 400 });
  }

  const formData = await request.formData();
  const uploadedFiles = formData.getAll("files") as File[];

  if (uploadedFiles.length === 0) {
    return data(
      { errors: { files: "Please select at least one file." } },
      { status: 400 },
    );
  }

  const tags = formData.getAll("tags");
  if (!tags.every((tag) => typeof tag === "string")) {
    return data({ errors: { general: "Invalid tags" } }, { status: 400 });
  }
  const tagIds = [...new Set(tags as string[])];
  const ownedTagCount = await TagService.count({
    _id: { $in: tagIds },
    team: project.team,
  });
  if (ownedTagCount !== tagIds.length) {
    return data({ errors: { general: "Invalid tags" } }, { status: 400 });
  }

  try {
    await FileService.processUploadedFiles({
      projectId: params.projectId,
      files: await Promise.all(
        uploadedFiles.map(async (file) => ({
          originalName: file.name,
          mimeType: file.type,
          size: file.size,
          buffer: Buffer.from(await file.arrayBuffer()),
        })),
      ),
      team: project.team as string,
      userId: user._id,
      tags: tagIds,
    });
  } catch (error) {
    const errorMessage =
      error instanceof Error ? error.message : "Unknown error";
    return data(
      { errors: { files: `File processing failed: ${errorMessage}` } },
      { status: 400 },
    );
  }

  if (!project.hasSetupProject) {
    await ProjectService.updateById(params.projectId, {
      hasSetupProject: true,
    });
  }

  trackServerEvent({ name: "sessions_uploaded", userId: user._id });

  return data({ success: true, intent: "UPLOAD_FILES" });
}

export default function UploadFilesPageRoute({
  loaderData,
  params,
}: Route.ComponentProps) {
  const { project } = loaderData;
  const navigate = useNavigate();

  const uploadMutation = useMutation<unknown, ApiRequestError, FormData>({
    mutationFn: (formData) =>
      requestApi({
        api: `/api/projects/${project._id}/files`,
        method: "POST",
        data: formData,
      }),
    onSuccess: () => {
      toast.success("Files uploaded successfully");
      navigate(projectFilesUrl(params.teamId, project._id));
    },
    onError: (error) => {
      toast.error(error.message || "Upload failed");
    },
  });

  const mtmDatasetMutation = useMutation({
    mutationFn: () =>
      requestApi({
        api: `/api/projects/${project._id}/mtm-dataset`,
        method: "POST",
      }),
    onSuccess: () => {
      toast.success("MTM dataset is being added to your project");
      navigate(projectUrl(params.teamId, project._id));
    },
    onError: (error) => {
      toast.error(error.message || "MTM dataset insertion failed");
    },
  });

  const fileError =
    uploadMutation.error?.code === "files"
      ? uploadMutation.error.message
      : undefined;

  const backLink = project.hasSetupProject
    ? projectFilesUrl(params.teamId, project._id)
    : "/";

  const breadcrumbs = [
    { text: "Projects", link: projectsUrl(params.teamId) },
    { text: project.name, link: backLink },
    { text: "Upload Files" },
  ];

  return (
    <div className="max-w-7xl p-8">
      <PageHeader>
        <PageHeaderLeft>
          <Breadcrumbs breadcrumbs={breadcrumbs} />
        </PageHeaderLeft>
        <PageHeaderRight>
          <Button
            size="sm"
            variant="ghost"
            className="text-muted-foreground"
            asChild
          >
            <Link to={backLink}>Cancel</Link>
          </Button>
        </PageHeaderRight>
      </PageHeader>
      <UploadFilesContainer
        isUploading={uploadMutation.isPending || mtmDatasetMutation.isPending}
        fileError={fileError}
        onUploadFilesClicked={uploadMutation.mutate}
        onUseMtmDatasetClicked={() => mtmDatasetMutation.mutate()}
      />
    </div>
  );
}
