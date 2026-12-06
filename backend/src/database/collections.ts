/**
 * Single source of truth for every MongoDB collection this application owns.
 *
 * The ER-ask database may already contain collections. `pnpm db:inspect`
 * compares the live database against this list and reports collisions; if a
 * name collides with pre-existing data, change it HERE (e.g. add a prefix)
 * so the ERP never writes into a collection it does not own.
 */
export const COLLECTIONS = {
  users: 'users',
  roles: 'roles',
  permissions: 'permissions',
  refreshTokens: 'refresh_tokens',
  branches: 'branches',
  auditLogs: 'audit_logs',
  settings: 'settings',
  sequences: 'sequences',
  notifications: 'notifications',
  documents: 'documents',
  inquiries: 'inquiries',
  customers: 'customers',
  customerInteractions: 'customer_interactions',
  kycReviews: 'kyc_reviews',
  loanProducts: 'loan_products',
  loanApplications: 'loan_applications',
  approvalWorkflows: 'approval_workflows',
  approvalRecords: 'approval_records',
  loans: 'loans',
  loanInstallments: 'loan_installments',
  disbursements: 'disbursements',
  repayments: 'repayments',
  collectionActions: 'collection_actions',
  glAccounts: 'gl_accounts',
  journalEntries: 'journal_entries',
  fiscalPeriods: 'fiscal_periods',
  jobRuns: 'job_runs',
  employees: 'employees',
  leaveRequests: 'leave_requests',
  attendanceRecords: 'attendance_records',
  payrollRuns: 'payroll_runs',
  payslips: 'payslips',
} as const;

export type CollectionName = (typeof COLLECTIONS)[keyof typeof COLLECTIONS];
