/** Money travels as integer cents. These helpers convert user input safely (no float drift). */

export function parseMoneyToCents(input: string): number | null {
  const s = input.replace(/[,\s]/g, '').replace(/^(LKR|Rs\.?)/i, '');
  if (s === '') return null;
  const m = /^(-)?(\d+)(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const cents = Number(m[2]) * 100 + Number((m[3] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(cents)) return null;
  return m[1] ? -cents : cents;
}

export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return '';
  const negative = cents < 0;
  const abs = Math.abs(cents);
  return `${negative ? '-' : ''}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, '0')}`;
}

export const sumCents = (values: Array<number | null | undefined>) => values.reduce<number>((t, v) => t + (v ?? 0), 0);
