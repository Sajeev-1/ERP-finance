import { diffDays } from '../../common/utils/dates.js';
import { roundHalfUp } from '../../common/utils/money.js';
import type { ArrearsBucket } from '../../settings/settings.defaults.js';
import { outstandingOf, type InstallmentBalance } from './allocation.js';

export type InstallmentStatus = 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE';

export interface InstallmentForState extends InstallmentBalance {
  dueDate: Date;
}

export interface LoanState {
  installmentStatuses: Array<{ id: string; status: InstallmentStatus }>;
  principalPaidCents: number;
  interestPaidCents: number;
  penaltyPaidCents: number;
  penaltyChargedCents: number;
  totalPaidCents: number;
  principalOutstandingCents: number;
  interestOutstandingCents: number;
  penaltyOutstandingCents: number;
  totalOutstandingCents: number;
  overdueInstallments: number;
  arrearsAmountCents: number;
  dpd: number;
  arrearsBucket: string;
  nextDueDate: Date | null;
  nextDueAmountCents: number;
  isFullyPaid: boolean;
}

export function bucketFor(dpd: number, buckets: ArrearsBucket[]): string {
  const match = buckets.find((b) => dpd >= b.minDpd && (b.maxDpd === null || dpd <= b.maxDpd));
  return match?.code ?? (dpd > 0 ? (buckets[buckets.length - 1]?.code ?? 'ARREARS') : 'CURRENT');
}

/** Derives every stored loan balance / arrears field from its installments. */
export function computeLoanState(installments: InstallmentForState[], today: Date, buckets: ArrearsBucket[]): LoanState {
  const sorted = [...installments].sort((a, b) => a.installmentNo - b.installmentNo);
  const state: LoanState = {
    installmentStatuses: [],
    principalPaidCents: 0,
    interestPaidCents: 0,
    penaltyPaidCents: 0,
    penaltyChargedCents: 0,
    totalPaidCents: 0,
    principalOutstandingCents: 0,
    interestOutstandingCents: 0,
    penaltyOutstandingCents: 0,
    totalOutstandingCents: 0,
    overdueInstallments: 0,
    arrearsAmountCents: 0,
    dpd: 0,
    arrearsBucket: 'CURRENT',
    nextDueDate: null,
    nextDueAmountCents: 0,
    isFullyPaid: false,
  };
  let oldestOverdue: Date | null = null;

  for (const inst of sorted) {
    const o = outstandingOf(inst);
    const outstanding = o.principal + o.interest + o.penalty;
    const paid = inst.principalPaidCents + inst.interestPaidCents + inst.penaltyPaidCents;
    state.principalPaidCents += inst.principalPaidCents;
    state.interestPaidCents += inst.interestPaidCents;
    state.penaltyPaidCents += inst.penaltyPaidCents;
    state.penaltyChargedCents += inst.penaltyChargedCents;
    state.principalOutstandingCents += o.principal;
    state.interestOutstandingCents += o.interest;
    state.penaltyOutstandingCents += o.penalty;

    let status: InstallmentStatus;
    if (outstanding <= 0) status = 'PAID';
    else if (inst.dueDate < today) {
      status = 'OVERDUE';
      state.overdueInstallments += 1;
      state.arrearsAmountCents += outstanding;
      if (!oldestOverdue) oldestOverdue = inst.dueDate;
    } else {
      status = paid > 0 ? 'PARTIAL' : 'PENDING';
      if (!state.nextDueDate) {
        state.nextDueDate = inst.dueDate;
        state.nextDueAmountCents = outstanding;
      }
    }
    state.installmentStatuses.push({ id: inst.id, status });
  }

  state.totalPaidCents = state.principalPaidCents + state.interestPaidCents + state.penaltyPaidCents;
  state.totalOutstandingCents = state.principalOutstandingCents + state.interestOutstandingCents + state.penaltyOutstandingCents;
  state.dpd = oldestOverdue ? Math.max(0, diffDays(today, oldestOverdue)) : 0;
  state.arrearsBucket = bucketFor(state.dpd, buckets);
  state.isFullyPaid = state.totalOutstandingCents === 0;
  return state;
}

export interface PenaltyInput {
  dueDate: Date;
  unpaidCents: number;
  /** Last date penalty has been charged through (null = never). */
  accruedThrough: Date | null;
}

/**
 * Penalty (default interest) on an overdue installment. Nothing is charged
 * while the installment is within the grace period; once the grace period is
 * exceeded, penalty is charged from the due date, at `monthlyRatePercent`
 * per 30 days on the unpaid scheduled amount.
 */
export function penaltyToAccrue(input: PenaltyInput, today: Date, monthlyRatePercent: number, graceDays: number): { penaltyCents: number; accruedThrough: Date | null } {
  if (input.unpaidCents <= 0 || monthlyRatePercent <= 0) return { penaltyCents: 0, accruedThrough: input.accruedThrough };
  const daysLate = diffDays(today, input.dueDate);
  if (daysLate <= graceDays) return { penaltyCents: 0, accruedThrough: input.accruedThrough };
  const from = input.accruedThrough && input.accruedThrough > input.dueDate ? input.accruedThrough : input.dueDate;
  const days = diffDays(today, from);
  if (days <= 0) return { penaltyCents: 0, accruedThrough: input.accruedThrough };
  const penaltyCents = roundHalfUp((input.unpaidCents * (monthlyRatePercent / 100) * days) / 30);
  return { penaltyCents, accruedThrough: today };
}
