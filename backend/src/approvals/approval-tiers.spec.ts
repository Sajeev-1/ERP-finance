import { canApprove, DEFAULT_LOAN_WORKFLOW, resolveTier, validateTiers } from './approval-tiers.js';

const tiers = DEFAULT_LOAN_WORKFLOW.tiers;

describe('approval tiers', () => {
  it('resolves the tier by amount', () => {
    expect(resolveTier(tiers, 50_000_000).name).toMatch(/Branch/);
    expect(resolveTier(tiers, 50_000_001).name).toMatch(/Credit/);
    expect(resolveTier(tiers, 900_000_000).name).toMatch(/Executive/);
  });

  it('checks role, permission and personal limit', () => {
    const bm = { roleCodes: ['BRANCH_MANAGER'], permissions: ['loans.approve'], approvalLimitCents: 50_000_000 };
    expect(canApprove(bm, resolveTier(tiers, 40_000_000), 40_000_000).allowed).toBe(true);
    expect(canApprove(bm, resolveTier(tiers, 60_000_000), 60_000_000).allowed).toBe(false);
    expect(canApprove({ ...bm, permissions: [] }, resolveTier(tiers, 1), 1).allowed).toBe(false);
    expect(canApprove({ ...bm, approvalLimitCents: 10 }, resolveTier(tiers, 100), 100).allowed).toBe(false);
  });

  it('validates tier configuration', () => {
    expect(() => validateTiers(tiers)).not.toThrow();
    expect(() => validateTiers([{ name: 'a', maxAmountCents: 10, roleCodes: ['X'] }])).toThrow(/no upper limit/);
  });
});
