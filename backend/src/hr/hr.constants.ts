export const EMPLOYMENT_TYPES = ['PERMANENT', 'PROBATION', 'CONTRACT', 'INTERN'] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];

export const EMPLOYEE_STATUSES = ['ACTIVE', 'SUSPENDED', 'RESIGNED', 'TERMINATED'] as const;
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];
/** Statuses that end employment; they require an exit date. */
export const EXIT_STATUSES: EmployeeStatus[] = ['RESIGNED', 'TERMINATED'];

export const DEDUCTION_KINDS = ['STAFF_LOAN', 'OTHER'] as const;
export type DeductionKind = (typeof DEDUCTION_KINDS)[number];

/** Day statuses an attendance marker can record. Leave days come from approved leave requests. */
export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'HALF_DAY', 'HOLIDAY'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export type LeaveStatus = (typeof LEAVE_STATUSES)[number];

export const PAYROLL_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'POSTED', 'PAID', 'CANCELLED'] as const;
export type PayrollStatus = (typeof PAYROLL_STATUSES)[number];
/** Once a run is posted, attendance and leave in its month and branch are frozen. */
export const LOCKING_PAYROLL_STATUSES: PayrollStatus[] = ['POSTED', 'PAID'];

export const ADJUSTMENT_TYPES = ['EARNING', 'DEDUCTION'] as const;
export type AdjustmentType = (typeof ADJUSTMENT_TYPES)[number];

/** Last four digits only, with a fixed-width prefix so the length is not revealed either. */
export const maskAccountNumber = (n: string | null | undefined) => (!n ? '' : n.length > 4 ? `••••${n.slice(-4)}` : n);
