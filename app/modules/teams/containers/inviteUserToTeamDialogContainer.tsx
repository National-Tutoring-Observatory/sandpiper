import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import requestApi from "~/modules/cache/helpers/requestApi";

import InviteUserToTeamDialog from "../components/inviteUserToTeamDialog";

export default function InviteUserToTeamDialogContainer({
  teamId,
}: {
  teamId: string;
}) {
  const [role, setRole] = useState("MEMBER");
  const [name, setName] = useState("");
  const [hasCopiedInviteLink, setHasCopiedInviteLink] = useState(false);
  const queryClient = useQueryClient();

  const generateInviteMutation = useMutation({
    mutationFn: () =>
      requestApi<{ data: { inviteId: string } }>({
        api: `/api/teams/${teamId}/user-invites`,
        method: "POST",
        data: { role, name },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: [`/api/teams/${teamId}/users`],
      });
    },
    onError: (error) => {
      toast.error(error.message || "Could not generate invite link");
    },
  });

  const inviteId = generateInviteMutation.data?.data.inviteId;
  const inviteLink = inviteId
    ? `${window.location.origin}/invite/${inviteId}`
    : "";

  const onRoleChanged = (role: string) => {
    setRole(role);
  };

  const onNameChanged = (name: string) => {
    setName(name);
  };

  const onGenerateInviteLinkClicked = () => {
    generateInviteMutation.mutate();
  };

  const onCopyInviteClicked = () => {
    navigator.clipboard.writeText(inviteLink);
    setHasCopiedInviteLink(true);
  };

  return (
    <InviteUserToTeamDialog
      role={role}
      name={name}
      inviteLink={inviteLink}
      hasCopiedInviteLink={hasCopiedInviteLink}
      isGeneratingInviteLink={
        generateInviteMutation.isPending || generateInviteMutation.isSuccess
      }
      onRoleChanged={onRoleChanged}
      onGenerateInviteLinkClicked={onGenerateInviteLinkClicked}
      onCopyInviteClicked={onCopyInviteClicked}
      onNameChanged={onNameChanged}
    />
  );
}
