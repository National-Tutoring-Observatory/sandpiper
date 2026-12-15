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
import { useState } from "react";
import type { ApiRequestError } from "~/modules/cache/helpers/requestApi";
import requestApi from "~/modules/cache/helpers/requestApi";
import addDialog from "~/modules/dialogs/addDialog";
import type { User } from "../users.types";

const EditUserDialog = ({
  user,
  onUserUpdated,
}: {
  user: User;
  onUserUpdated: () => void;
}) => {
  const [name, setName] = useState(user.name || "");
  const [email, setEmail] = useState(user.email || "");
  const updateUserMutation = useMutation<unknown, ApiRequestError>({
    mutationFn: () =>
      requestApi({
        api: `/api/users/${user._id}`,
        method: "PUT",
        data: { name, email },
      }),
    onSuccess: () => {
      addDialog(null);
      onUserUpdated();
    },
  });

  const isSubmitting = updateUserMutation.isPending;
  const error = updateUserMutation.error;
  const isEmailError = error?.code === "email";

  const onSubmit = () => {
    updateUserMutation.mutate();
  };

  const isSubmitButtonDisabled = isSubmitting;

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>Edit user</DialogTitle>
        <DialogDescription></DialogDescription>
      </DialogHeader>
      <div className="grid gap-4">
        <div className="grid gap-2">
          <Label>Username</Label>
          <Input value={user.username || ""} disabled />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="name">Name</Label>
          <Input
            id="name"
            name="name"
            defaultValue={name}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
            disabled={isSubmitting}
          />
        </div>
        <div className="grid gap-2">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            name="email"
            type="email"
            defaultValue={email}
            autoComplete="off"
            onChange={(e) => setEmail(e.target.value)}
            disabled={isSubmitting}
          />
          {isEmailError && (
            <p className="text-destructive text-body">{error.message}</p>
          )}
        </div>
        {error && !isEmailError && (
          <p className="text-destructive text-body">{error.message}</p>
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
          disabled={isSubmitButtonDisabled}
          onClick={onSubmit}
        >
          {isSubmitting ? "Saving..." : "Save user"}
        </Button>
      </DialogFooter>
    </DialogContent>
  );
};

export default EditUserDialog;
