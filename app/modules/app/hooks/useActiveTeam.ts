import { useCallback, useContext, useEffect, useMemo } from "react";
import { useMatch, useNavigate } from "react-router";
import { AuthenticationContext } from "~/modules/authentication/authentication.context";
import useCache from "~/modules/cache/hooks/useCache";
import { projectsUrl } from "~/modules/projects/helpers/projectUrls";
import {
  readActiveTeamFromBrowser,
  writeActiveTeamToBrowser,
} from "~/modules/teams/helpers/activeTeamCookie";
import type { Team } from "~/modules/teams/teams.types";
import type { User } from "~/modules/users/users.types";

export default function useActiveTeam(): {
  activeTeamId: string | null;
  activeTeam: Team | null;
  availableTeams: Team[];
  switchActiveTeam: (id: string) => void;
} {
  const user = useContext(AuthenticationContext) as User | null;
  const teamMatch = useMatch("/teams/:teamId/*");
  const teamIdFromUrl = teamMatch?.params.teamId ?? null;

  const navigate = useNavigate();

  // Including the URL team lets super admins viewing a non-member team still see its metadata.
  const teams = useCache({
    api: "/api/available-teams",
    query: { include: teamIdFromUrl ?? undefined },
    enabled: Boolean(user),
  });

  useEffect(() => {
    if (teamIdFromUrl) writeActiveTeamToBrowser(teamIdFromUrl);
  }, [teamIdFromUrl]);

  const availableTeams: Team[] = useMemo(() => teams.data ?? [], [teams.data]);

  const activeTeamId = useMemo(() => {
    if (teamIdFromUrl) return teamIdFromUrl;
    const stored = readActiveTeamFromBrowser();
    if (stored && user?.teams.some((t) => t.team === stored)) return stored;
    const personal = availableTeams.find((t) => t.isPersonal);
    if (personal) return personal._id;
    return user?.teams[0]?.team ?? null;
  }, [teamIdFromUrl, user, availableTeams]);

  const activeTeam = useMemo(() => {
    if (!activeTeamId) return null;
    return availableTeams.find((t) => t._id === activeTeamId) ?? null;
  }, [activeTeamId, availableTeams]);

  const switchActiveTeam = useCallback(
    (id: string) => {
      writeActiveTeamToBrowser(id);
      navigate(projectsUrl(id));
    },
    [navigate],
  );

  return { activeTeamId, activeTeam, availableTeams, switchActiveTeam };
}
