import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useMutation } from "@tanstack/react-query";
import { AlertCircleIcon } from "lucide-react";
import { useState } from "react";
import requestApi from "~/modules/cache/helpers/requestApi";
import addDialog from "~/modules/dialogs/addDialog";
import type { Project } from "../projects.types";
import ProjectNameAlert from "./projectNameAlert";

const CreateProjectDialog = ({
  teamId,
  onProjectCreated,
}: {
  teamId: string;
  onProjectCreated: (project: Project) => void;
}) => {
  const [name, setName] = useState("");
  const createProjectMutation = useMutation({
    mutationFn: () =>
      requestApi<{ data: Project }>({
        api: `/api/teams/${teamId}/projects`,
        method: "POST",
        data: { name },
      }),
    onSuccess: ({ data }) => {
      addDialog(null);
      onProjectCreated(data);
    },
  });

  const isSubmitting = createProjectMutation.isPending;
  const error = createProjectMutation.error?.message;

  const onProjectNameChanged = (event: React.ChangeEvent<HTMLInputElement>) => {
    setName(event.target.value);
  };

  const onSubmit = () => {
    createProjectMutation.mutate();
  };

  const isSubmitButtonDisabled = name.trim().length < 3;

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Create a new project</DialogTitle>
        <DialogDescription>
          Give your project a name. This can be changed at a later date but
          giving a description now will make it easier to find later.
        </DialogDescription>
      </DialogHeader>
      <div className="grid gap-3">
        <Label htmlFor="name-1">Name</Label>
        <Input
          id="name-1"
          name="name"
          defaultValue={name}
          autoComplete="off"
          onChange={onProjectNameChanged}
          disabled={isSubmitting}
        />
        {error ? (
          <Alert variant="destructive">
            <AlertCircleIcon />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : (
          <ProjectNameAlert name={name} />
        )}
      </div>
      <DialogFooter className="justify-end">
        <DialogClose asChild>
          <Button type="button" variant="secondary" disabled={isSubmitting}>
            Cancel
          </Button>
        </DialogClose>
        <Button
          type="button"
          disabled={isSubmitButtonDisabled || isSubmitting}
          onClick={onSubmit}
        >
          {isSubmitting ? "Creating..." : "Create project"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
};

export default CreateProjectDialog;
