export type Roles = "SUPER_ADMIN" | "ADMIN" | "USER";

export type StartLoginInput = {
  provider: "github" | "orcid";
  returnTo?: string;
  inviteId?: string;
};

export type CompleteOnboardingInput = {
  institution: string;
  userRole: string;
  useCases: string[];
  scholarshipInterest: boolean;
};
