export const AUDIT_ACTIONS = [
  "ADD_SUPERADMIN",
  "REMOVE_SUPERADMIN",
  "ENABLE_MAINTENANCE",
  "DISABLE_MAINTENANCE",
  "RECONCILE_TEAM_BILLING_BALANCE",
  "SUPERADMIN_REQUEST_TEAM_ADMIN",
] as const;

export type AuditAction = (typeof AUDIT_ACTIONS)[number];

export interface AuditRecord {
  _id: string;
  action: AuditAction;
  performedBy: string | null;
  performedByUsername: string;
  context: Record<string, unknown>;
  createdAt: Date;
}

export type GetAuditsInput = {
  currentPage?: number;
  searchValue?: string;
  sort?: string;
  actions?: AuditAction[];
};
