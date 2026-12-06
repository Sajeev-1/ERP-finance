/** The authenticated principal attached to every request (req.user). */
export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  roleCodes: string[];
  permissions: string[];
  /** Primary branch of the user. */
  branchId: string;
  /** Branches the user may access. Empty when `allBranches` is true. */
  allowedBranchIds: string[];
  allBranches: boolean;
  /** Highest loan approval limit (cents) across the user's roles. */
  approvalLimitCents: number;
  mustChangePassword: boolean;
  sessionFamilyId?: string;
}

export interface RequestMeta {
  ip?: string;
  userAgent?: string;
  requestId?: string;
}
