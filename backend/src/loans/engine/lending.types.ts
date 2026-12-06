export const INTEREST_METHODS = ['FLAT', 'REDUCING_BALANCE'] as const;
export type InterestMethod = (typeof INTEREST_METHODS)[number];
export const REPAYMENT_FREQUENCIES = ['MONTHLY', 'WEEKLY'] as const;
export type RepaymentFrequency = (typeof REPAYMENT_FREQUENCIES)[number];
export const FEE_TYPES = ['PERCENT', 'FIXED'] as const;
export type FeeType = (typeof FEE_TYPES)[number];

export interface FeeRule {
  type: FeeType;
  /** PERCENT: percentage of principal (e.g. 2.5). FIXED: amount in cents. */
  value: number;
}

export const PERIODS_PER_YEAR: Record<RepaymentFrequency, number> = { MONTHLY: 12, WEEKLY: 52 };
