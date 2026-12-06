import { DEFAULT_SETTINGS } from '../../settings/settings.defaults.js';
import { parseDateOnly } from '../../common/utils/dates.js';
import { bucketFor, computeLoanState, penaltyToAccrue, type InstallmentForState } from './loan-state.js';

const d = parseDateOnly;
const buckets = DEFAULT_SETTINGS.lending.arrearsBuckets;
const inst = (no: number, due: string, paid = 0): InstallmentForState => ({
  id: `i${no}`,
  installmentNo: no,
  dueDate: d(due),
  principalDueCents: 1000,
  interestDueCents: 100,
  penaltyChargedCents: 0,
  principalPaidCents: paid,
  interestPaidCents: 0,
  penaltyPaidCents: 0,
});

describe('computeLoanState', () => {
  it('derives arrears, DPD, bucket and next due', () => {
    const s = computeLoanState([inst(1, '2026-01-10'), inst(2, '2026-02-10'), inst(3, '2026-03-10')], d('2026-02-20'), buckets);
    expect(s.overdueInstallments).toBe(2);
    expect(s.dpd).toBe(41);
    expect(s.arrearsBucket).toBe('DPD_31_60');
    expect(s.arrearsAmountCents).toBe(2200);
    expect(s.nextDueDate?.toISOString().slice(0, 10)).toBe('2026-03-10');
    expect(s.totalOutstandingCents).toBe(3300);
  });

  it('marks fully paid loans', () => {
    const paid = (no: number) => ({ ...inst(no, '2026-01-10'), principalPaidCents: 1000, interestPaidCents: 100 });
    const s = computeLoanState([paid(1), paid(2)], d('2026-05-01'), buckets);
    expect(s.isFullyPaid).toBe(true);
    expect(s.dpd).toBe(0);
    expect(s.arrearsBucket).toBe('CURRENT');
  });

  it('maps DPD to buckets', () => {
    expect(bucketFor(0, buckets)).toBe('CURRENT');
    expect(bucketFor(30, buckets)).toBe('DPD_1_30');
    expect(bucketFor(91, buckets)).toBe('DPD_90_PLUS');
  });
});

describe('penaltyToAccrue', () => {
  const base = { dueDate: d('2026-01-10'), unpaidCents: 100_000, accruedThrough: null };
  it('charges nothing within the grace period', () => {
    expect(penaltyToAccrue(base, d('2026-01-13'), 3, 3).penaltyCents).toBe(0);
  });
  it('charges from the due date once grace is exceeded', () => {
    // 3% per month on 1,000.00 for 10 days = 10.00
    const r = penaltyToAccrue(base, d('2026-01-20'), 3, 3);
    expect(r.penaltyCents).toBe(1000);
    expect(r.accruedThrough?.toISOString().slice(0, 10)).toBe('2026-01-20');
  });
  it('is idempotent for the same day and incremental afterwards', () => {
    const accrued = { ...base, accruedThrough: d('2026-01-20') };
    expect(penaltyToAccrue(accrued, d('2026-01-20'), 3, 3).penaltyCents).toBe(0);
    expect(penaltyToAccrue(accrued, d('2026-01-21'), 3, 3).penaltyCents).toBe(100);
  });
});
