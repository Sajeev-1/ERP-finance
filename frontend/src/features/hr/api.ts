import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api/http';
import type { BranchRef } from '@/types/api';

export const EMPLOYMENT_TYPES = ['PERMANENT', 'PROBATION', 'CONTRACT', 'INTERN'] as const;
export const EMPLOYEE_STATUSES = ['ACTIVE', 'SUSPENDED', 'RESIGNED', 'TERMINATED'] as const;
export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'HALF_DAY', 'HOLIDAY'] as const;
export const LEAVE_STATUSES = ['PENDING', 'APPROVED', 'REJECTED', 'CANCELLED'] as const;
export const PAYROLL_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'POSTED', 'PAID', 'CANCELLED'] as const;
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (year: number, month: number) => `${MONTHS[month - 1]} ${year}`;

type BranchField = BranchRef | string;
export const branchCode = (b: BranchField | undefined | null) => (b && typeof b === 'object' ? b.code : '');

export interface SalaryStructure {
  basicCents: number;
  allowances: Array<{ name: string; amountCents: number; epfLiable: boolean }>;
  deductions: Array<{ name: string; amountCents: number; kind: 'STAFF_LOAN' | 'OTHER' }>;
}

export interface Employee {
  _id: string;
  employeeNumber: string;
  branchId: BranchField;
  userId?: { _id: string; fullName: string; email: string; status: string } | string | null;
  title?: string | null;
  fullName: string;
  nameWithInitials?: string | null;
  nic?: string | null;
  nicMasked?: boolean;
  dateOfBirth?: string | null;
  gender?: 'MALE' | 'FEMALE' | null;
  mobile: string;
  email?: string | null;
  address: string;
  department: string;
  designation: string;
  employmentType: (typeof EMPLOYMENT_TYPES)[number];
  joinDate: string;
  confirmationDate?: string | null;
  status: (typeof EMPLOYEE_STATUSES)[number];
  exitDate?: string | null;
  exitReason?: string;
  epfEligible: boolean;
  epfNumber?: string | null;
  /** Present only for users with employees.viewSensitive. */
  salary?: SalaryStructure;
  bank?: { bankName: string; branchName: string; accountNumber: string; accountName: string };
  createdBy?: { fullName: string } | null;
  createdAt: string;
}

export interface EmployeeLookup {
  _id: string;
  employeeNumber: string;
  fullName: string;
  designation: string;
  department: string;
  status: string;
}

export interface LeaveType {
  code: string;
  label: string;
  daysPerYear: number;
  paid: boolean;
}

export interface LeaveCalendar {
  leaveTypes: LeaveType[];
  weeklyOffDays: number[];
  holidays: Array<{ date: string; name: string }>;
}

export interface LeaveBalance {
  leaveType: string;
  label: string;
  paid: boolean;
  entitlement: number;
  taken: number;
  pending: number;
  remaining: number | null;
}

export interface LeaveRequest {
  _id: string;
  requestNumber: string;
  employeeId: { _id: string; employeeNumber: string; fullName: string; designation: string } | string;
  branchId: BranchField;
  leaveType: string;
  leaveTypeLabel: string;
  paid: boolean;
  fromDate: string;
  toDate: string;
  halfDay: boolean;
  days: number;
  reason: string;
  status: (typeof LEAVE_STATUSES)[number];
  createdBy?: { _id: string; fullName: string } | string | null;
  decidedBy?: { fullName: string } | null;
  decidedAt?: string | null;
  decisionNote?: string;
  createdAt: string;
}

export interface AttendanceDay {
  date: string;
  branchId: string;
  workingDay: boolean;
  holiday: { date: string; name: string } | null;
  locked: boolean;
  future: boolean;
  rows: Array<{
    employee: EmployeeLookup;
    record: { status: (typeof ATTENDANCE_STATUSES)[number]; checkIn?: string | null; checkOut?: string | null; overtimeHours: number; remarks: string; markedBy?: { fullName: string } | null } | null;
    leave: { label: string; fraction: number; paid: boolean } | null;
  }>;
}

export type DayCode = 'P' | 'A' | 'H' | 'HO' | 'L' | 'LH' | 'UL' | 'OFF' | '';

export interface MonthSummary {
  workingDays: number;
  present: number;
  absent: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  unmarked: number;
  overtimeHours: number;
  noPayDays: number;
}

export interface MonthRegister {
  year: number;
  month: number;
  locked: boolean;
  dates: string[];
  rows: Array<{ employee: EmployeeLookup; days: Record<string, DayCode>; summary: MonthSummary }>;
}

export interface PayrollTotals {
  employees: number;
  grossCents: number;
  epfEmployeeCents: number;
  epfEmployerCents: number;
  etfCents: number;
  apitCents: number;
  staffLoanCents: number;
  otherDeductionsCents: number;
  netCents: number;
  warnings: number;
}

export interface Payslip {
  _id: string;
  runId: string;
  employeeId: string;
  year: number;
  month: number;
  status: string;
  employee: { employeeNumber: string; fullName: string; designation: string; department: string; epfNumber?: string | null; bankName: string; bankBranch: string; accountNumber: string; accountName: string };
  payableDays: number;
  daysInMonth: number;
  overtimeHours: number;
  noPayDays: number;
  epfEligible: boolean;
  basicCents: number;
  allowances: Array<{ name: string; amountCents: number; epfLiable: boolean }>;
  overtimeCents: number;
  noPayCents: number;
  adjustments: Array<{ _id?: string; label: string; amountCents: number; type: 'EARNING' | 'DEDUCTION'; epfLiable: boolean }>;
  earningAdjustmentsCents: number;
  grossCents: number;
  epfLiableCents: number;
  epfEmployeeCents: number;
  epfEmployerCents: number;
  etfCents: number;
  apitCents: number;
  deductions: Array<{ name: string; amountCents: number; kind: 'STAFF_LOAN' | 'OTHER' }>;
  staffLoanCents: number;
  otherDeductionsCents: number;
  totalDeductionsCents: number;
  netCents: number;
  warnings: string[];
  company?: { name: string; address: string };
}

export interface PayrollRun {
  _id: string;
  runNumber: string;
  branchId: BranchField;
  year: number;
  month: number;
  status: (typeof PAYROLL_STATUSES)[number];
  totals: PayrollTotals;
  calculatedAt?: string | null;
  createdBy?: { _id: string; fullName: string } | null;
  submittedBy?: { _id: string; fullName: string } | null;
  submittedAt?: string | null;
  approvedBy?: { fullName: string } | null;
  postedAt?: string | null;
  journalEntryId?: { _id: string; jvNumber: string } | null;
  paidBy?: { fullName: string } | null;
  paidOn?: string | null;
  paymentAccountCode?: string | null;
  paymentJournalEntryId?: { _id: string; jvNumber: string } | null;
  rejectionReason: string;
  notes: string;
  createdAt: string;
  payslips?: Payslip[];
}

export interface MyHr {
  linked: boolean;
  year?: number;
  employee?: Omit<Employee, 'salary' | 'bank'> & { bank: { bankName: string; accountNumber: string } };
  balances?: LeaveBalance[];
  requests?: LeaveRequest[];
  payslips?: Array<Pick<Payslip, '_id' | 'year' | 'month' | 'status' | 'grossCents' | 'totalDeductionsCents' | 'netCents'>>;
}

export function useLeaveCalendar() {
  return useQuery({ queryKey: ['hr', 'leave-types'], queryFn: () => apiGet<LeaveCalendar>('/hr/leave/types'), staleTime: 5 * 60_000 });
}

export function useEmployeeLookup(branchId?: string, enabled = true) {
  return useQuery({ queryKey: ['hr', 'employees', 'lookup', branchId ?? ''], queryFn: () => apiGet<EmployeeLookup[]>('/hr/employees/lookup', { branchId }), staleTime: 60_000, enabled });
}

/** Working days between two yyyy-MM-dd dates (inclusive), mirroring the server rule. */
export function countLeaveDays(from: string, to: string, halfDay: boolean, cal: Pick<LeaveCalendar, 'weeklyOffDays' | 'holidays'> | undefined): number | null {
  if (!from || !to || !cal || to < from) return null;
  const holidays = new Set(cal.holidays.map((h) => h.date));
  let days = 0;
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d = new Date(d.getTime() + 86_400_000)) {
    if (!cal.weeklyOffDays.includes(d.getUTCDay()) && !holidays.has(d.toISOString().slice(0, 10))) days += 1;
  }
  if (!halfDay) return days;
  return days === 1 && from === to ? 0.5 : null;
}

export const formatDays = (n: number) => `${n} day${n === 1 ? '' : 's'}`;
