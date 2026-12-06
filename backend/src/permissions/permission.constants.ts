/**
 * Permission catalogue. Keys are `module.action`. This list is the single
 * source of truth: `pnpm seed` upserts it into the `permissions` collection
 * and grants every key to SUPER_ADMIN. The frontend mirrors it in
 * frontend/src/types/permissions.ts.
 */
export const PERMISSION_CATALOGUE = {
  dashboard: {
    'dashboard.view': 'View the dashboard',
  },
  inquiries: {
    'inquiries.read': 'View customer inquiries',
    'inquiries.manage': 'Create, update, assign and convert inquiries',
  },
  customers: {
    'customers.read': 'View customers',
    'customers.create': 'Register customers',
    'customers.update': 'Edit customers and log interactions',
    'customers.viewSensitive': 'View unmasked NIC and sensitive data',
    'kyc.verify': 'Verify or reject customer KYC',
  },
  documents: {
    'documents.read': 'View and download documents',
    'documents.upload': 'Upload documents',
    'documents.delete': 'Remove documents',
  },
  loanProducts: {
    'loanProducts.read': 'View loan products',
    'loanProducts.manage': 'Create and edit loan products',
  },
  loans: {
    'loans.read': 'View loan applications and loan accounts',
    'loans.create': 'Create, edit and submit loan applications',
    'loans.review': 'Review and recommend loan applications',
    'loans.approve': 'Approve or reject loan applications (within approval limit)',
    'loans.disburse': 'Disburse approved loans',
  },
  repayments: {
    'repayments.read': 'View receipts',
    'repayments.create': 'Accept loan repayments',
    'repayments.reverse': 'Reverse receipts',
  },
  collections: {
    'collections.read': 'View arrears and collection worklists',
    'collections.act': 'Log collection actions and promises to pay',
    'collections.manage': 'Assign collection officers and run the arrears job',
  },
  accounting: {
    'accounting.read': 'View chart of accounts, journals and ledgers',
    'accounting.manageAccounts': 'Maintain the chart of accounts',
    'journals.create': 'Create manual journal vouchers',
    'journals.approve': 'Approve and post manual journal vouchers',
    'periods.manage': 'Open and close fiscal periods',
  },
  reports: {
    'reports.view': 'View reports',
    'reports.export': 'Export reports',
  },
  hr: {
    'employees.read': 'View employee records',
    'employees.manage': 'Create and edit employees',
    'employees.viewSensitive': 'View employee salary, bank and NIC details',
    'attendance.read': 'View attendance',
    'attendance.manage': 'Mark and correct attendance',
    'leave.read': 'View leave requests and balances',
    'leave.manage': 'Record leave on behalf of employees',
    'leave.approve': 'Approve or reject leave requests',
  },
  payroll: {
    'payroll.read': 'View payroll runs and payslips',
    'payroll.process': 'Prepare, calculate and submit payroll runs',
    'payroll.approve': 'Approve, post and pay payroll runs',
  },
  administration: {
    'users.read': 'View users',
    'users.manage': 'Create and manage users',
    'roles.read': 'View roles and permissions',
    'roles.manage': 'Create and manage roles',
    'branches.read': 'View branches',
    'branches.manage': 'Create and manage branches',
    'branches.all': 'Access data of all branches',
    'settings.read': 'View system settings',
    'settings.manage': 'Change system settings',
    'audit.read': 'View the audit log',
  },
} as const;

type Catalogue = typeof PERMISSION_CATALOGUE;
export type PermissionKey = {
  [M in keyof Catalogue]: keyof Catalogue[M];
}[keyof Catalogue];

export const ALL_PERMISSIONS: PermissionKey[] = Object.values(PERMISSION_CATALOGUE).flatMap(
  (group) => Object.keys(group) as PermissionKey[],
);

export function permissionEntries(): Array<{ key: PermissionKey; module: string; description: string }> {
  return Object.entries(PERMISSION_CATALOGUE).flatMap(([module, group]) =>
    Object.entries(group).map(([key, description]) => ({
      key: key as PermissionKey,
      module,
      description: description as string,
    })),
  );
}
