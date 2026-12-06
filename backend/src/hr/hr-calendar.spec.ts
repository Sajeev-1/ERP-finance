import { describe, expect, it } from 'vitest';
import { parseDateOnly } from '../common/utils/dates.js';
import { leaveDayCount, monthRange, workingDates } from './hr-calendar.js';

const d = parseDateOnly;
const calendar = { weeklyOffDays: [0], holidays: ['2026-12-25'] };

describe('hr calendar', () => {
  it('skips weekly off days (1 December 2026 is a Tuesday)', () => {
    expect(leaveDayCount(d('2026-12-07'), d('2026-12-13'), false, calendar)).toBe(6);
  });

  it('skips holidays', () => {
    const dates = workingDates(d('2026-12-21'), d('2026-12-27'), calendar).map((x) => x.toISOString().slice(0, 10));
    expect(dates).toEqual(['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-26']);
  });

  it('counts a half day only for a single working day', () => {
    expect(leaveDayCount(d('2026-12-08'), d('2026-12-08'), true, calendar)).toBe(0.5);
    expect(leaveDayCount(d('2026-12-13'), d('2026-12-13'), true, calendar)).toBeNaN(); // a Sunday
    expect(leaveDayCount(d('2026-12-08'), d('2026-12-09'), true, calendar)).toBeNaN();
  });

  it('describes a month', () => {
    const m = monthRange(2026, 2);
    expect([m.start.toISOString().slice(0, 10), m.end.toISOString().slice(0, 10), m.days]).toEqual(['2026-02-01', '2026-02-28', 28]);
  });
});
