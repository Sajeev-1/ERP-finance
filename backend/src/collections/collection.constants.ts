export const COLLECTION_ACTION_TYPES = ['CALL', 'SMS', 'VISIT', 'LETTER', 'DEMAND_NOTICE', 'PROMISE_TO_PAY', 'NOTE'] as const;
export const COLLECTION_OUTCOMES = ['CONTACTED', 'NO_ANSWER', 'WRONG_NUMBER', 'PROMISED', 'REFUSED', 'DISPUTED', 'PAID', 'OTHER'] as const;
export const PROMISE_STATUSES = ['PENDING', 'KEPT', 'BROKEN', 'SUPERSEDED'] as const;
export type CollectionActionType = (typeof COLLECTION_ACTION_TYPES)[number];
export type PromiseStatus = (typeof PROMISE_STATUSES)[number];

/**
 * A promise is kept when the customer pays at least the promised amount
 * between the day it was made and the promised date (inclusive).
 */
export function evaluatePromise(
  promise: { amountCents: number; promisedDate: Date },
  paidSinceCents: number,
  today: Date,
): PromiseStatus {
  if (paidSinceCents >= promise.amountCents) return 'KEPT';
  if (today > promise.promisedDate) return 'BROKEN';
  return 'PENDING';
}
