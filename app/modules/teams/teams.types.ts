export interface Team {
  _id: string;
  name: string;
  createdAt: string;
  billingUser?: string;
  stripeCustomerId?: string;
  isPersonal?: boolean;
  createdBy?: string;
}

export const TEAM_ROLES = ["ADMIN", "MEMBER"] as const;
export type TeamRole = (typeof TEAM_ROLES)[number];

export function isTeamRole(v: unknown): v is TeamRole {
  return typeof v === "string" && (TEAM_ROLES as readonly string[]).includes(v);
}

export const TEAM_ASSIGNMENT_OPTIONS = ["temporary", "permanent"] as const;

export type TeamAssignmentOption = (typeof TEAM_ASSIGNMENT_OPTIONS)[number];

export function isTeamAssignmentOption(v: unknown): v is TeamAssignmentOption {
  return (
    typeof v === "string" &&
    (TEAM_ASSIGNMENT_OPTIONS as readonly string[]).includes(v)
  );
}

export type GetTeamsInput = {
  currentPage?: number;
  searchValue?: string;
  sort?: string;
};

export type TeamIdInput = {
  teamId: string;
};

export type UpdateTeamInput = TeamIdInput & {
  name: string;
};

export type GetAvailableTeamsInput = {
  include?: string;
};

export type GetTeamUsersInput = TeamIdInput & {
  searchValue?: string;
  sort?: string;
};

export type AddTeamUsersInput = TeamIdInput & {
  users: { userId: string; role: TeamRole }[];
};

export type TeamUserInput = TeamIdInput & {
  userId: string;
};

export type UpdateTeamUserInput = TeamUserInput & {
  role: TeamRole;
};

export type RequestTeamAccessInput = TeamIdInput & {
  reason: string;
  option: TeamAssignmentOption;
};

export type InviteTeamUserInput = TeamIdInput & {
  name?: string;
  role: TeamRole;
};

export type GetTeamInviteLinksInput = TeamIdInput & {
  currentPage?: number;
  searchValue?: string;
  sort?: string;
};

export type CreateTeamInviteLinkInput = TeamIdInput & {
  name: string;
  maxUses: number;
};

export type TeamInviteLinkInput = TeamIdInput & {
  inviteLinkId: string;
};

export type GetTeamProjectsInput = TeamIdInput & {
  currentPage?: number;
  searchValue?: string;
  sort?: string;
};

export type CreateTeamProjectInput = TeamIdInput & {
  name: string;
};
