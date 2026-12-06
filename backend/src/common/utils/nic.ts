/**
 * Sri Lankan National Identity Card (NIC) parsing.
 *
 * Old format: YYDDDSSSCV  — 9 digits + V/X (e.g. 853400937V)
 * New format: YYYYDDDSSSSC — 12 digits     (e.g. 198534000937)
 *
 * DDD is the day of the year of birth; 500 is added for females. The NIC day
 * numbering always treats February as having 29 days.
 */
export interface NicInfo {
  normalized: string;
  format: 'OLD' | 'NEW';
  birthYear: number;
  dateOfBirth: Date | null;
  gender: 'MALE' | 'FEMALE';
}

const OLD_NIC = /^(\d{2})(\d{3})(\d{4})[VX]$/;
const NEW_NIC = /^(\d{4})(\d{3})(\d{5})$/;
// Month lengths in a leap year — NIC day numbers always assume 29 days in February.
const LEAP_MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

export function normalizeNic(value: string): string {
  return value.replace(/\s+/g, '').toUpperCase();
}

export function parseNic(value: string, now: Date = new Date()): NicInfo | null {
  const normalized = normalizeNic(value);
  let year: number;
  let dayCode: number;
  let format: NicInfo['format'];

  const oldMatch = OLD_NIC.exec(normalized);
  const newMatch = NEW_NIC.exec(normalized);
  if (oldMatch) {
    format = 'OLD';
    year = 1900 + Number(oldMatch[1]);
    dayCode = Number(oldMatch[2]);
  } else if (newMatch) {
    format = 'NEW';
    year = Number(newMatch[1]);
    dayCode = Number(newMatch[2]);
  } else {
    return null;
  }

  const gender: NicInfo['gender'] = dayCode > 500 ? 'FEMALE' : 'MALE';
  const dayOfYear = dayCode > 500 ? dayCode - 500 : dayCode;
  if (dayOfYear < 1 || dayOfYear > 366) return null;
  if (year < 1900 || year > now.getUTCFullYear()) return null;

  let remaining = dayOfYear;
  let month = 0;
  while (remaining > LEAP_MONTH_DAYS[month]) {
    remaining -= LEAP_MONTH_DAYS[month];
    month += 1;
  }
  const candidate = new Date(Date.UTC(year, month, remaining));
  // 29 Feb in a non-leap year cannot be a real birth date.
  const dateOfBirth = candidate.getUTCMonth() === month ? candidate : null;

  return { normalized, format, birthYear: year, dateOfBirth, gender };
}

export function isValidNic(value: string): boolean {
  return parseNic(value) !== null;
}

/** Masks all but the last 4 characters, e.g. ******0937V. */
export function maskNic(value: string | null | undefined): string | null {
  if (!value) return value ?? null;
  return value.length <= 4 ? '****' : `${'*'.repeat(value.length - 4)}${value.slice(-4)}`;
}
