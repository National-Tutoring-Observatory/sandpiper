import { useState } from "react";
import useCache from "~/modules/cache/hooks/useCache";
import TeamsSelector from "../components/teamsSelector";

export default function TeamsSelectorContainer({
  team,
  onTeamSelected,
}: {
  team: string | null;
  onTeamSelected: (selectedTeam: string) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);

  const availableTeams = useCache({ api: "/api/available-teams" });

  const onToggleDropdown = (isOpen: boolean) => {
    setIsOpen(isOpen);
  };

  return (
    <TeamsSelector
      selectedTeam={team}
      teams={availableTeams.data ?? []}
      isOpen={isOpen}
      isLoading={availableTeams.isPending}
      onToggleDropdown={onToggleDropdown}
      onTeamSelected={onTeamSelected}
    />
  );
}
