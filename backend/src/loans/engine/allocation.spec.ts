import { allocatePayment, totalOutstanding, type InstallmentBalance } from './allocation.js';

const inst = (no: number, p: number, i: number, pen = 0, paid: Partial<InstallmentBalance> = {}): InstallmentBalance => ({
  id: `i${no}`,
  installmentNo: no,
  principalDueCents: p,
  interestDueCents: i,
  penaltyChargedCents: pen,
  principalPaidCents: 0,
  interestPaidCents: 0,
  penaltyPaidCents: 0,
  ...paid,
});

describe('allocatePayment', () => {
  it('settles the oldest installment first, penalty → interest → principal', () => {
    const { allocations, unallocatedCents } = allocatePayment([inst(2, 1000, 200), inst(1, 1000, 200, 50)], 1500);
    expect(unallocatedCents).toBe(0);
    expect(allocations[0]).toMatchObject({ installmentNo: 1, penaltyCents: 50, interestCents: 200, principalCents: 1000 });
    expect(allocations[1]).toMatchObject({ installmentNo: 2, penaltyCents: 0, interestCents: 200, principalCents: 50 });
  });

  it('respects partially paid components and a custom order', () => {
    const { allocations } = allocatePayment([inst(1, 1000, 200, 0, { interestPaidCents: 150 })], 300, ['PRINCIPAL', 'INTEREST', 'PENALTY']);
    expect(allocations[0]).toMatchObject({ principalCents: 300, interestCents: 0 });
  });

  it('reports any excess as unallocated', () => {
    const list = [inst(1, 1000, 100)];
    expect(totalOutstanding(list)).toBe(1100);
    expect(allocatePayment(list, 1500).unallocatedCents).toBe(400);
  });

  it('rejects non-positive or fractional amounts', () => {
    expect(() => allocatePayment([inst(1, 100, 0)], 0)).toThrow();
    expect(() => allocatePayment([inst(1, 100, 0)], 10.5)).toThrow();
  });
});
