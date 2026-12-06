import { ALL_PERMISSIONS, type PermissionKey } from './permission.constants.js';

export interface DefaultRole {
  code: string;
  name: string;
  description: string;
  permissions: PermissionKey[];
  /** Loan approval limit in cents (LKR × 100). 0 = cannot approve. */
  approvalLimitCents: number;
}

const LKR = (rupees: number) => rupees * 100;

const READ_CORE: PermissionKey[] = [
  'dashboard.view',
  'inquiries.read',
  'customers.read',
  'documents.read',
  'loanProducts.read',
  'loans.read',
  'repayments.read',
  'collections.read',
  'branches.read',
];

export const DEFAULT_ROLES: DefaultRole[] = [
  {
    code: 'SUPER_ADMIN',
    name: 'Super Administrator',
    description: 'Unrestricted access to every module and branch',
    permissions: ALL_PERMISSIONS,
    approvalLimitCents: Number.MAX_SAFE_INTEGER,
  },
  {
    code: 'GENERAL_MANAGER',
    name: 'General Manager',
    description: 'Company-wide oversight and highest credit approval tier',
    permissions: ALL_PERMISSIONS.filter(
      (p) => !['users.manage', 'roles.manage', 'settings.manage', 'accounting.manageAccounts'].includes(p),
    ),
    approvalLimitCents: Number.MAX_SAFE_INTEGER,
  },
  {
    code: 'CREDIT_MANAGER',
    name: 'Credit Manager',
    description: 'Credit appraisal and mid-tier approvals across branches',
    permissions: [
      ...READ_CORE,
      'branches.all',
      'customers.viewSensitive',
      'kyc.verify',
      'loans.review',
      'loans.approve',
      'reports.view',
      'reports.export',
    ],
    approvalLimitCents: LKR(2_000_000),
  },
  {
    code: 'BRANCH_MANAGER',
    name: 'Branch Manager',
    description: 'Runs a branch; approves loans within the branch limit',
    permissions: [
      ...READ_CORE,
      'inquiries.manage',
      'customers.create',
      'customers.update',
      'customers.viewSensitive',
      'kyc.verify',
      'documents.upload',
      'loans.create',
      'loans.review',
      'loans.approve',
      'loans.disburse',
      'repayments.create',
      'repayments.reverse',
      'collections.act',
      'collections.manage',
      'accounting.read',
      'reports.view',
      'reports.export',
      'users.read',
      'audit.read',
      'employees.read',
      'attendance.read',
      'attendance.manage',
      'leave.read',
      'leave.approve',
    ],
    approvalLimitCents: LKR(500_000),
  },
  {
    code: 'CREDIT_OFFICER',
    name: 'Credit Officer',
    description: 'Appraises applications and verifies KYC',
    permissions: [...READ_CORE, 'customers.viewSensitive', 'kyc.verify', 'documents.upload', 'loans.review', 'reports.view'],
    approvalLimitCents: 0,
  },
  {
    code: 'LOAN_OFFICER',
    name: 'Loan Officer',
    description: 'Originates customers and loan applications',
    permissions: [
      ...READ_CORE,
      'inquiries.manage',
      'customers.create',
      'customers.update',
      'documents.upload',
      'loans.create',
      'collections.act',
    ],
    approvalLimitCents: 0,
  },
  {
    code: 'FRONT_OFFICE',
    name: 'Front Office Executive',
    description: 'Handles walk-in and phone inquiries',
    permissions: ['dashboard.view', 'inquiries.read', 'inquiries.manage', 'customers.read', 'customers.create', 'documents.read', 'documents.upload', 'loanProducts.read', 'branches.read'],
    approvalLimitCents: 0,
  },
  {
    code: 'CASHIER',
    name: 'Cashier',
    description: 'Accepts repayments and handles disbursement payouts',
    permissions: ['dashboard.view', 'customers.read', 'loans.read', 'loans.disburse', 'repayments.read', 'repayments.create', 'branches.read'],
    approvalLimitCents: 0,
  },
  {
    code: 'COLLECTION_OFFICER',
    name: 'Collection Officer',
    description: 'Follows up arrears and records promises to pay',
    permissions: ['dashboard.view', 'customers.read', 'loans.read', 'repayments.read', 'repayments.create', 'collections.read', 'collections.act', 'branches.read'],
    approvalLimitCents: 0,
  },
  {
    code: 'ACCOUNTANT',
    name: 'Accountant',
    description: 'Maintains the general ledger and financial reports',
    permissions: [
      'dashboard.view',
      'loans.read',
      'repayments.read',
      'branches.read',
      'branches.all',
      'accounting.read',
      'accounting.manageAccounts',
      'journals.create',
      'journals.approve',
      'periods.manage',
      'reports.view',
      'reports.export',
      'payroll.read',
      'payroll.approve',
    ],
    approvalLimitCents: 0,
  },
  {
    code: 'AUDITOR',
    name: 'Internal Auditor',
    description: 'Read-only access across the company, including the audit log',
    permissions: ALL_PERMISSIONS.filter(
      (p) =>
        p.endsWith('.read') ||
        p === 'dashboard.view' ||
        p === 'reports.view' ||
        p === 'reports.export' ||
        p === 'branches.all' ||
        p === 'customers.viewSensitive',
    ),
    approvalLimitCents: 0,
  },
  {
    code: 'HR_OFFICER',
    name: 'HR Officer',
    description: 'Maintains employees, attendance and leave, and prepares payroll',
    permissions: [
      'dashboard.view',
      'branches.read',
      'branches.all',
      'users.read',
      'employees.read',
      'employees.manage',
      'employees.viewSensitive',
      'attendance.read',
      'attendance.manage',
      'leave.read',
      'leave.manage',
      'leave.approve',
      'payroll.read',
      'payroll.process',
    ],
    approvalLimitCents: 0,
  },
];

/**
 * Permissions introduced after a release. `pnpm seed` adds each release's keys once to the
 * existing system roles that hold them by default (recorded in role.seededGrants), so an
 * upgrade grants new features without undoing permissions an administrator removed later.
 */
export interface PermissionRelease {
  id: string;
  /** Keys new in this release; each system role gets the ones it holds by default. */
  newPermissions: PermissionKey[];
  /** Existing keys newly given to specific roles in this release. */
  extraGrants?: Record<string, PermissionKey[]>;
  /** Updated role descriptions, applied only while the stored text is still the previous default. */
  descriptions?: Record<string, { from: string; to: string }>;
}

export const PERMISSION_RELEASES: PermissionRelease[] = [
  {
    id: '2026-12-hr-payroll',
    newPermissions: [
      'employees.read',
      'employees.manage',
      'employees.viewSensitive',
      'attendance.read',
      'attendance.manage',
      'leave.read',
      'leave.manage',
      'leave.approve',
      'payroll.read',
      'payroll.process',
      'payroll.approve',
    ],
    extraGrants: { HR_OFFICER: ['branches.all'] },
    descriptions: {
      HR_OFFICER: { from: 'Reserved for the HR & payroll modules (phase 2)', to: 'Maintains employees, attendance and leave, and prepares payroll' },
    },
  },
];

/** Permissions a release adds to one role (its defaults among the new keys, plus extra grants). */
export function releaseGrantsFor(release: PermissionRelease, role: DefaultRole): PermissionKey[] {
  const fromDefaults = release.newPermissions.filter((p) => role.permissions.includes(p));
  return [...new Set([...fromDefaults, ...(release.extraGrants?.[role.code] ?? [])])];
}
