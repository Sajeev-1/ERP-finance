export interface PageMeta {
  total: number;
  page: number;
  limit: number;
  pages: number;
}

export interface Paginated<T> {
  items: T[];
  meta: PageMeta;
}

export type Id = string;

export interface Ref {
  _id: Id;
  code?: string;
  name?: string;
  fullName?: string;
}

export interface BranchRef {
  _id: Id;
  code: string;
  name: string;
  isHeadOffice?: boolean;
}

export interface Profile {
  id: Id;
  email: string;
  fullName: string;
  employeeCode: string | null;
  designation: string | null;
  phone: string | null;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
  roles: Array<{ _id: Id; code: string; name: string }>;
  branch: BranchRef;
  branches: BranchRef[];
  allBranches: boolean;
  permissions: string[];
  approvalLimitCents: number;
}

export interface AuthResponse {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
  user: Profile;
}

export interface Address {
  line1: string;
  line2?: string;
  city: string;
  district: string;
  province: string;
  postalCode?: string;
}
