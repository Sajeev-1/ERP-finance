import { addMonthsUtc, businessToday, diffDays, fiscalYearOf, parseDateOnly, toDateOnlyString } from './dates.js';

describe('dates', () => {
  it('evaluates "today" in Asia/Colombo', () => {
    // 19:00 UTC on 4 Dec is 00:30 on 5 Dec in Colombo (UTC+05:30)
    expect(toDateOnlyString(businessToday('Asia/Colombo', new Date('2026-12-04T19:00:00Z')))).toBe('2026-12-05');
  });
  it('clamps month arithmetic to month end', () => {
    expect(toDateOnlyString(addMonthsUtc(parseDateOnly('2026-01-31'), 1))).toBe('2026-02-28');
    expect(toDateOnlyString(addMonthsUtc(parseDateOnly('2028-01-31'), 1))).toBe('2028-02-29');
  });
  it('computes day differences and the Sri Lankan fiscal year', () => {
    expect(diffDays(parseDateOnly('2026-03-01'), parseDateOnly('2026-02-01'))).toBe(28);
    expect(fiscalYearOf(parseDateOnly('2026-03-31')).label).toBe('2025/26');
    expect(fiscalYearOf(parseDateOnly('2026-04-01')).label).toBe('2026/27');
  });
  it('rejects impossible dates', () => {
    expect(() => parseDateOnly('2026-02-30')).toThrow();
  });
});
