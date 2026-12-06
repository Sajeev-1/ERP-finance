import { addDaysUtc, toDateOnlyString } from '../common/utils/dates.js';

export interface WorkCalendar {
  /** 0 = Sunday … 6 = Saturday. */
  weeklyOffDays: number[];
  /** yyyy-MM-dd strings. */
  holidays: Iterable<string>;
}

export function isWorkingDay(date: Date, calendar: { weeklyOffDays: number[]; holidaySet: Set<string> }): boolean {
  return !calendar.weeklyOffDays.includes(date.getUTCDay()) && !calendar.holidaySet.has(toDateOnlyString(date));
}

/** Working dates from `from` to `to` inclusive (UTC midnight dates). */
export function workingDates(from: Date, to: Date, calendar: WorkCalendar): Date[] {
  const holidaySet = new Set(calendar.holidays);
  const out: Date[] = [];
  for (let d = from; d.getTime() <= to.getTime(); d = addDaysUtc(d, 1)) {
    if (isWorkingDay(d, { weeklyOffDays: calendar.weeklyOffDays, holidaySet })) out.push(d);
  }
  return out;
}

/**
 * Leave days a request consumes: working days in the range, or 0.5 for a half day
 * (only allowed for a single working day).
 */
export function leaveDayCount(from: Date, to: Date, halfDay: boolean, calendar: WorkCalendar): number {
  const days = workingDates(from, to, calendar).length;
  if (!halfDay) return days;
  return days === 1 && from.getTime() === to.getTime() ? 0.5 : Number.NaN;
}

/** "2026-12" → { year: 2026, month: 12, start, end } with UTC dates. */
export function monthRange(year: number, month: number): { start: Date; end: Date; days: number } {
  const start = new Date(Date.UTC(year, month - 1, 1));
  const end = new Date(Date.UTC(year, month, 0));
  return { start, end, days: end.getUTCDate() };
}
