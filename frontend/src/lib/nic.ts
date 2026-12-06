/** Client-side mirror of backend/src/common/utils/nic.ts (display hints only; the server validates). */
export interface NicInfo {
  normalized: string;
  format: 'OLD' | 'NEW';
  birthYear: number;
  dateOfBirth: string | null;
  gender: 'MALE' | 'FEMALE';
}

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

export function parseNic(input: string): NicInfo | null {
  const value = input.trim().toUpperCase();
  let year: number;
  let dayCode: number;
  let format: NicInfo['format'];
  let m = /^(\d{2})(\d{3})(\d{3})(\d)([VX])$/.exec(value);
  if (m) {
    year = 1900 + Number(m[1]);
    dayCode = Number(m[2]);
    format = 'OLD';
  } else {
    m = /^((?:19|20)\d{2})(\d{3})(\d{4})(\d)$/.exec(value);
    if (!m) return null;
    year = Number(m[1]);
    dayCode = Number(m[2]);
    format = 'NEW';
  }
  const gender = dayCode > 500 ? 'FEMALE' : 'MALE';
  const day = dayCode > 500 ? dayCode - 500 : dayCode;
  if (day < 1 || day > 366) return null;
  // NIC day numbering always counts 29 February (day 60).
  let dateOfBirth: string | null = null;
  if (day !== 60 || isLeap(year)) {
    const offset = day > 60 && !isLeap(year) ? day - 2 : day - 1;
    const d = new Date(Date.UTC(year, 0, 1 + offset));
    dateOfBirth = d.toISOString().slice(0, 10);
  }
  return { normalized: value, format, birthYear: year, dateOfBirth, gender };
}
