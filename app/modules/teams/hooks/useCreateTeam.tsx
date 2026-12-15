import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import requestApi from "~/modules/cache/helpers/requestApi";
import addDialog from "~/modules/dialogs/addDialog";
import CreateTeamDialog from "../components/createTeamDialog";

export default function useCreateTeam(
  switchActiveTeam: (id: string) => void,
): () => void {
  const queryClient = useQueryClient();

  const createTeamMutation = useMutation({
    mutationFn: (name: string) =>
      requestApi<{ data: { _id: string } }>({
        api: "/api/teams",
        method: "POST",
        data: { name },
      }),
    onSuccess: ({ data }) => {
      toast.success("Team created");
      queryClient.invalidateQueries({ queryKey: ["/api/authentication"] });
      queryClient.invalidateQueries({ queryKey: ["/api/available-teams"] });
      switchActiveTeam(data._id);
    },
    onError: (error) => {
      toast.error(error.message || "Could not create team");
    },
  });

  return () => {
    addDialog(
      <CreateTeamDialog
        onCreateNewTeamClicked={(name: string) =>
          createTeamMutation.mutate(name)
        }
      />,
    );
  };
}
