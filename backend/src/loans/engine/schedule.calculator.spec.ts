import { parseDateOnly, toDateOnlyString } from '../../common/utils/dates.js';
import { buildSchedule, computeFees } from './schedule.calculator.js';

const d = parseDateOnly;

describe('buildSchedule', () => {
  it('builds a reducing-balance (EMI) schedule matching the textbook amortization', () => {
    // LKR 100,000 at 12% p.a. over 12 months → EMI LKR 8,884.88
    const s = buildSchedule({ principalCents: 10_000_000, annualRatePercent: 12, tenure: 12, frequency: 'MONTHLY', method: 'REDUCING_BALANCE', disbursementDate: d('2026-01-15') });
    expect(s.installmentCents).toBe(888_488);
    expect(s.rows[0].interestCents).toBe(100_000); // 1% of 100,000
    expect(s.rows[0].principalCents).toBe(788_488);
    expect(s.rows.reduce((t, r) => t + r.principalCents, 0)).toBe(10_000_000);
    expect(s.rows.at(-1)!.closingBalanceCents).toBe(0);
    expect(s.totalPayableCents).toBe(10_000_000 + s.totalInterestCents);
    expect(Math.abs(s.rows.at(-1)!.totalCents - 888_488)).toBeLessThan(50); // residue only
    expect(toDateOnlyString(s.firstDueDate)).toBe('2026-02-15');
    expect(toDateOnlyString(s.maturityDate)).toBe('2027-01-15');
  });

  it('builds a flat-rate schedule with the residue on the last installment', () => {
    // LKR 100,000 at 24% flat for 12 months → interest LKR 24,000
    const s = buildSchedule({ principalCents: 10_000_000, annualRatePercent: 24, tenure: 12, frequency: 'MONTHLY', method: 'FLAT', disbursementDate: d('2026-01-31') });
    expect(s.totalInterestCents).toBe(2_400_000);
    expect(s.rows[0].principalCents).toBe(833_333);
    expect(s.rows[0].interestCents).toBe(200_000);
    expect(s.rows.at(-1)!.principalCents).toBe(833_337);
    expect(s.rows.reduce((t, r) => t + r.principalCents, 0)).toBe(10_000_000);
    // Month-end clamping without drift: 31 Jan → 28 Feb → 31 Mar
    expect(toDateOnlyString(s.rows[0].dueDate)).toBe('2026-02-28');
    expect(toDateOnlyString(s.rows[1].dueDate)).toBe('2026-03-31');
  });

  it('supports weekly schedules and zero interest', () => {
    const s = buildSchedule({ principalCents: 5_000_000, annualRatePercent: 0, tenure: 10, frequency: 'WEEKLY', method: 'REDUCING_BALANCE', disbursementDate: d('2026-03-02') });
    expect(s.totalInterestCents).toBe(0);
    expect(toDateOnlyString(s.rows[1].dueDate)).toBe('2026-03-16');
    expect(s.rows.every((r) => r.principalCents === 500_000)).toBe(true);
  });

  it('rejects invalid input', () => {
    expect(() => buildSchedule({ principalCents: 0, annualRatePercent: 10, tenure: 12, frequency: 'MONTHLY', method: 'FLAT', disbursementDate: d('2026-01-01') })).toThrow();
    expect(() => buildSchedule({ principalCents: 100, annualRatePercent: 10, tenure: 0, frequency: 'MONTHLY', method: 'FLAT', disbursementDate: d('2026-01-01') })).toThrow();
    expect(() =>
      buildSchedule({ principalCents: 100_00, annualRatePercent: 10, tenure: 2, frequency: 'MONTHLY', method: 'FLAT', disbursementDate: d('2026-01-01'), firstDueDate: d('2026-01-01') }),
    ).toThrow(/first due date/);
  });
});

describe('computeFees', () => {
  it('computes percentage and fixed fees', () => {
    const f = computeFees(10_000_000, { type: 'PERCENT', value: 2.5 }, { type: 'FIXED', value: 150_000 });
    expect(f).toEqual({ processingFeeCents: 250_000, documentationFeeCents: 150_000, totalFeesCents: 400_000, netDisbursementCents: 9_600_000 });
  });
});
