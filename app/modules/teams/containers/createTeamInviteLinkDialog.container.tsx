import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import requestApi from "~/modules/cache/helpers/requestApi";
import CreateTeamInviteLinkDialog from "../components/createTeamInviteLinkDialog";

interface Props {
  teamId: string;
}

export default function CreateTeamInviteLinkDialogContainer({ teamId }: Props) {
  const [name, setName] = useState("");
  const [maxUses, setMaxUses] = useState(20);
  const [hasCopied, setHasCopied] = useState(false);
  const queryClient = useQueryClient();
  const inviteLinksApi = `/api/teams/${teamId}/invite-links`;

  const createInviteLinkMutation = useMutation({
    mutationFn: () =>
      requestApi<{ data: { slug: string } }>({
        api: inviteLinksApi,
        method: "POST",
        data: { name: name.trim(), maxUses },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [inviteLinksApi] });
    },
    onError: (error) => {
      toast.error(error.message || "An error occurred");
    },
  });

  const isCreating = createInviteLinkMutation.isPending;
  const createdSlug = createInviteLinkMutation.data?.data.slug;
  const inviteLink = createdSlug
    ? `${typeof window !== "undefined" ? window.location.origin : ""}/join/${createdSlug}`
    : "";

  const submitCreate = () => {
    createInviteLinkMutation.mutate();
  };

  const submitCopy = () => {
    if (!inviteLink) return;
    navigator.clipboard.writeText(inviteLink);
    setHasCopied(true);
  };

  return (
    <CreateTeamInviteLinkDialog
      name={name}
      maxUses={maxUses}
      inviteLink={inviteLink}
      hasCopied={hasCopied}
      isCreating={isCreating}
      onNameChanged={setName}
      onMaxUsesChanged={setMaxUses}
      onCreateClicked={submitCreate}
      onCopyClicked={submitCopy}
    />
  );
}
