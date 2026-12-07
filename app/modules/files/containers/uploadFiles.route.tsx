import { Button } from "@/components/ui/button";
import {
  PageHeader,
  PageHeaderLeft,
  PageHeaderRight,
} from "@/components/ui/pageHeader";
import { useMutation } from "@tanstack/react-query";
import { Link, redirect, useNavigate } from "react-router";
import { toast } from "sonner";
import Breadcrumbs from "~/modules/app/components/breadcrumbs";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import type { ApiRequestError } from "~/modules/cache/helpers/requestApi";
import requestApi from "~/modules/cache/helpers/requestApi";
import ProjectAuthorization from "~/modules/projects/authorization";
import {
  projectFilesUrl,
  projectsUrl,
  projectUrl,
} from "~/modules/projects/helpers/projectUrls";
import { ProjectService } from "~/modules/projects/project";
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
