import type { AllocationComponent } from '../../settings/settings.defaults.js';

export interface InstallmentBalance {
  id: string;
  installmentNo: number;
  principalDueCents: number;
  interestDueCents: number;
  penaltyChargedCents: number;
  principalPaidCents: number;
  interestPaidCents: number;
  penaltyPaidCents: number;
}

export interface Allocation {
  installmentId: string;
  installmentNo: number;
  principalCents: number;
  interestCents: number;
  penaltyCents: number;
}

export function outstandingOf(i: InstallmentBalance) {
  return {
    principal: i.principalDueCents - i.principalPaidCents,
    interest: i.interestDueCents - i.interestPaidCents,
    penalty: i.penaltyChargedCents - i.penaltyPaidCents,
  };
}

export function totalOutstanding(installments: InstallmentBalance[]): number {
  return installments.reduce((sum, i) => {
    const o = outstandingOf(i);
    return sum + o.principal + o.interest + o.penalty;
  }, 0);
}

/**
 * Allocates a payment to installments oldest-first. Within each installment
 * the components are settled in the configured order (default: penalty →
 * interest → principal). Advance payments flow into future installments.
 */
export function allocatePayment(
  installments: InstallmentBalance[],
  amountCents: number,
  order: AllocationComponent[] = ['PENALTY', 'INTEREST', 'PRINCIPAL'],
): { allocations: Allocation[]; unallocatedCents: number } {
  if (!Number.isInteger(amountCents) || amountCents <= 0) throw new Error('Payment amount must be a positive integer (cents)');
  let remaining = amountCents;
  const allocations: Allocation[] = [];
  const sorted = [...installments].sort((a, b) => a.installmentNo - b.installmentNo);

  for (const inst of sorted) {
    if (remaining === 0) break;
    const due = outstandingOf(inst);
    const alloc: Allocation = { installmentId: inst.id, installmentNo: inst.installmentNo, principalCents: 0, interestCents: 0, penaltyCents: 0 };
    for (const component of order) {
      if (remaining === 0) break;
      const key = component === 'PENALTY' ? 'penalty' : component === 'INTEREST' ? 'interest' : 'principal';
      const take = Math.min(remaining, Math.max(0, due[key]));
      if (take > 0) {
        if (key === 'penalty') alloc.penaltyCents += take;
        else if (key === 'interest') alloc.interestCents += take;
        else alloc.principalCents += take;
        remaining -= take;
      }
    }
    if (alloc.principalCents + alloc.interestCents + alloc.penaltyCents > 0) allocations.push(alloc);
  }
  return { allocations, unallocatedCents: remaining };
}
