export interface TierDefinition {
  name: string;
  maxAmountCents?: number | null;
  roleCodes: string[];
}

export interface Approver {
  roleCodes: string[];
  permissions: string[];
  approvalLimitCents: number;
}

const LKR = (rupees: number) => rupees * 100;

export const DEFAULT_LOAN_WORKFLOW = {
  type: 'LOAN_APPLICATION',
  requireRecommendation: true,
  tiers: [
    { name: 'Branch approval (≤ LKR 500,000)', maxAmountCents: LKR(500_000), roleCodes: ['BRANCH_MANAGER', 'CREDIT_MANAGER', 'GENERAL_MANAGER', 'SUPER_ADMIN'] },
    { name: 'Credit management (≤ LKR 2,000,000)', maxAmountCents: LKR(2_000_000), roleCodes: ['CREDIT_MANAGER', 'GENERAL_MANAGER', 'SUPER_ADMIN'] },
    { name: 'Executive approval (> LKR 2,000,000)', maxAmountCents: null, roleCodes: ['GENERAL_MANAGER', 'SUPER_ADMIN'] },
  ] as TierDefinition[],
};

/** The first tier whose ceiling covers the amount (tiers sorted ascending, last open-ended). */
export function resolveTier(tiers: TierDefinition[], amountCents: number): TierDefinition {
  const sorted = [...tiers].sort((a, b) => (a.maxAmountCents ?? Infinity) - (b.maxAmountCents ?? Infinity));
  const tier = sorted.find((t) => t.maxAmountCents === null || t.maxAmountCents === undefined || amountCents <= t.maxAmountCents);
  if (!tier) throw new Error('No approval tier covers this amount');
  return tier;
}

/** An approver needs the permission, a role named in the tier, and a sufficient personal limit. */
export function canApprove(approver: Approver, tier: TierDefinition, amountCents: number): { allowed: boolean; reason?: string } {
  if (!approver.permissions.includes('loans.approve')) return { allowed: false, reason: 'You do not hold the loan approval permission' };
  if (!approver.roleCodes.some((r) => tier.roleCodes.includes(r))) {
    return { allowed: false, reason: `This amount requires approval at tier "${tier.name}" (${tier.roleCodes.join(', ')})` };
  }
  if (approver.approvalLimitCents < amountCents) return { allowed: false, reason: 'The amount exceeds your personal approval limit' };
  return { allowed: true };
}

export function validateTiers(tiers: TierDefinition[]): void {
  if (!tiers.length) throw new Error('At least one approval tier is required');
  const openEnded = tiers.filter((t) => t.maxAmountCents === null || t.maxAmountCents === undefined);
  if (openEnded.length !== 1) throw new Error('Exactly one tier must have no upper limit');
  const bounded = tiers.filter((t) => typeof t.maxAmountCents === 'number').map((t) => t.maxAmountCents as number);
  if (new Set(bounded).size !== bounded.length) throw new Error('Tier limits must be distinct');
  if (tiers.some((t) => !t.roleCodes.length)) throw new Error('Every tier needs at least one role');
}
