import { useQueryClient } from "@tanstack/react-query";
import { redirect } from "react-router";
import { toast } from "sonner";
import requireAuth from "~/modules/authentication/helpers/requireAuth";
import useCache from "~/modules/cache/hooks/useCache";
import addDialog from "~/modules/dialogs/addDialog";
import TeamAuthorization from "../authorization";
import EditTeamDialog from "../components/editTeamDialog";
import TeamComponent from "../components/team";
import { adminTeamsUrl } from "../helpers/teamUrls";
import { TeamService } from "../team";
import type { Team } from "../teams.types";
import type { Route } from "./+types/team.route";

export async function loader({ request, params }: Route.LoaderArgs) {
  const userSession = await requireAuth({ request });

  if (!TeamAuthorization.canView(userSession, params.teamId)) {
    return redirect("/");
  }

  const team = await TeamService.findById(params.teamId);
  if (!team) {
    return redirect(adminTeamsUrl());
  }
  return {};
}

export function HydrateFallback() {
  return <div>Loading...</div>;
}

export default function TeamRoute({ params }: Route.ComponentProps) {
  const queryClient = useQueryClient();
  const team = useCache({ api: `/api/teams/${params.teamId}` });

  const submitUpdateTeam = (name: string) => {
    team.mutate(
      { method: "PUT", data: { name } },
      {
        onSuccess: () => {
          toast.success("Updated team");
          addDialog(null);
          queryClient.invalidateQueries({
            queryKey: ["/api/available-teams"],
          });
        },
        onError: (error) => {
          toast.error(error.message || "An error occurred");
        },
      },
    );
  };

  const openEditTeamDialog = (teamData: Team) => {
    addDialog(
      <EditTeamDialog
        team={teamData}
        onEditTeamClicked={(teamData: Team) => submitUpdateTeam(teamData.name)}
      />,
    );
  };

  if (!team.data) return null;

  return (
    <TeamComponent
      team={team.data as Team}
      onEditTeamButtonClicked={openEditTeamDialog}
    />
  );
}
