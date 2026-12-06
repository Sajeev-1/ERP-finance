/**
 * Money helpers. Every amount in the system is an integer number of cents
 * (LKR minor units) — never a floating-point rupee value.
 */

/** Round half away from zero, tolerant of binary floating-point noise (e.g. 2.675). */
export function roundHalfUp(value: number): number {
  const sign = value < 0 ? -1 : 1;
  return sign * Math.floor(Math.abs(value) + 0.5 + 1e-9);
}

/** Converts a rupee amount (number or decimal string) to integer cents. */
export function toCents(amount: number | string): number {
  if (typeof amount === 'string') {
    const trimmed = amount.replace(/,/g, '').trim();
    if (!/^-?\d+(\.\d{1,2})?$/.test(trimmed)) {
      throw new Error(`Invalid money amount: ${amount}`);
    }
    const negative = trimmed.startsWith('-');
    const [whole, frac = ''] = trimmed.replace('-', '').split('.');
    const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'));
    return negative ? -cents : cents;
  }
  return roundHalfUp(amount * 100);
}

export function fromCents(cents: number): number {
  return cents / 100;
}

/** Percentage of an amount in cents, rounded half-up to the cent. */
export function percentOf(cents: number, percent: number): number {
  return roundHalfUp((cents * percent) / 100);
}

/** Splits `total` into `parts` integer pieces; the last piece absorbs the remainder. */
export function splitEvenly(total: number, parts: number): number[] {
  if (!Number.isInteger(total) || !Number.isInteger(parts) || parts <= 0) {
    throw new Error('splitEvenly expects integer total and a positive integer number of parts');
  }
  const base = Math.floor(total / parts);
  const result = Array.from({ length: parts }, () => base);
  result[parts - 1] = total - base * (parts - 1);
  return result;
}

export function sumCents(values: number[]): number {
  return values.reduce((acc, v) => acc + v, 0);
}

export function formatLkr(cents: number): string {
  return new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR' }).format(cents / 100);
}
