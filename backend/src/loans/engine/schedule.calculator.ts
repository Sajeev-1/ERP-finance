import { addDaysUtc, addMonthsUtc } from '../../common/utils/dates.js';
import { percentOf, roundHalfUp, splitEvenly } from '../../common/utils/money.js';
import { PERIODS_PER_YEAR, type FeeRule, type InterestMethod, type RepaymentFrequency } from './lending.types.js';

export interface ScheduleInput {
  principalCents: number;
  /** Nominal annual rate in percent, e.g. 24 for 24% p.a. */
  annualRatePercent: number;
  /** Number of installments. */
  tenure: number;
  frequency: RepaymentFrequency;
  method: InterestMethod;
  disbursementDate: Date;
  /** Defaults to one period after disbursement. */
  firstDueDate?: Date;
}

export interface ScheduleRow {
  installmentNo: number;
  dueDate: Date;
  openingBalanceCents: number;
  principalCents: number;
  interestCents: number;
  totalCents: number;
  closingBalanceCents: number;
}

export interface Schedule {
  rows: ScheduleRow[];
  installmentCents: number;
  totalInterestCents: number;
  totalPayableCents: number;
  firstDueDate: Date;
  maturityDate: Date;
}

export function dueDateFor(firstDueDate: Date, index: number, frequency: RepaymentFrequency): Date {
  // Each date is computed from the first due date (not cumulatively) so month-end clamping does not drift.
  return frequency === 'MONTHLY' ? addMonthsUtc(firstDueDate, index) : addDaysUtc(firstDueDate, index * 7);
}

export function defaultFirstDueDate(disbursementDate: Date, frequency: RepaymentFrequency): Date {
  return frequency === 'MONTHLY' ? addMonthsUtc(disbursementDate, 1) : addDaysUtc(disbursementDate, 7);
}

/**
 * Builds a repayment schedule in integer cents.
 *
 * FLAT: interest = P × r × years, spread evenly; principal spread evenly.
 * REDUCING_BALANCE: equal installments (EMI = P·i / (1 − (1+i)^−n)); each
 * period's interest is charged on the opening balance.
 * Rounding residue is absorbed by the final installment so principal always
 * sums exactly to the amount disbursed.
 */
export function buildSchedule(input: ScheduleInput): Schedule {
  const { principalCents: P, annualRatePercent, tenure: n, frequency, method } = input;
  if (!Number.isInteger(P) || P <= 0) throw new Error('principalCents must be a positive integer');
  if (!Number.isInteger(n) || n <= 0 || n > 520) throw new Error('tenure must be between 1 and 520 installments');
  if (annualRatePercent < 0 || annualRatePercent > 200) throw new Error('annualRatePercent must be between 0 and 200');

  // Anchor every due date on one reference date so month-end clamping never drifts:
  // default schedules anchor on the disbursement date (offset 1 period), explicit ones on the first due date.
  const anchor = input.firstDueDate ?? input.disbursementDate;
  const offset = input.firstDueDate ? 0 : 1;
  const due = (k: number) => dueDateFor(anchor, k + offset, frequency);
  const firstDueDate = due(0);
  if (firstDueDate <= input.disbursementDate) throw new Error('The first due date must be after the disbursement date');
  const periodRate = annualRatePercent / 100 / PERIODS_PER_YEAR[frequency];
  const rows: ScheduleRow[] = [];

  if (method === 'FLAT' || periodRate === 0) {
    const totalInterest = roundHalfUp(P * periodRate * n);
    const principalParts = splitEvenly(P, n);
    const interestParts = splitEvenly(totalInterest, n);
    let balance = P;
    for (let k = 0; k < n; k++) {
      const principal = principalParts[k];
      const interest = interestParts[k];
      rows.push({
        installmentNo: k + 1,
        dueDate: due(k),
        openingBalanceCents: balance,
        principalCents: principal,
        interestCents: interest,
        totalCents: principal + interest,
        closingBalanceCents: balance - principal,
      });
      balance -= principal;
    }
  } else {
    const emi = roundHalfUp((P * periodRate) / (1 - Math.pow(1 + periodRate, -n)));
    let balance = P;
    for (let k = 0; k < n; k++) {
      const interest = roundHalfUp(balance * periodRate);
      const isLast = k === n - 1;
      let principal = isLast ? balance : Math.min(emi - interest, balance);
      if (principal < 0) principal = 0;
      rows.push({
        installmentNo: k + 1,
        dueDate: due(k),
        openingBalanceCents: balance,
        principalCents: principal,
        interestCents: interest,
        totalCents: principal + interest,
        closingBalanceCents: balance - principal,
      });
      balance -= principal;
    }
  }

  const totalInterestCents = rows.reduce((s, r) => s + r.interestCents, 0);
  return {
    rows,
    installmentCents: rows[0].totalCents,
    totalInterestCents,
    totalPayableCents: P + totalInterestCents,
    firstDueDate,
    maturityDate: rows[rows.length - 1].dueDate,
  };
}

export function feeAmount(rule: FeeRule | null | undefined, principalCents: number): number {
  if (!rule || rule.value <= 0) return 0;
  return rule.type === 'PERCENT' ? percentOf(principalCents, rule.value) : Math.round(rule.value);
}

export function computeFees(
  principalCents: number,
  processingFee?: FeeRule | null,
  documentationFee?: FeeRule | null,
): { processingFeeCents: number; documentationFeeCents: number; totalFeesCents: number; netDisbursementCents: number } {
  const processingFeeCents = feeAmount(processingFee, principalCents);
  const documentationFeeCents = feeAmount(documentationFee, principalCents);
  const totalFeesCents = processingFeeCents + documentationFeeCents;
  return { processingFeeCents, documentationFeeCents, totalFeesCents, netDisbursementCents: principalCents - totalFeesCents };
}
