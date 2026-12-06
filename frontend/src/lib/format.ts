const lkr = new Intl.NumberFormat('en-LK', { style: 'currency', currency: 'LKR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const amount = new Intl.NumberFormat('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('en-LK', { notation: 'compact', maximumFractionDigits: 1 });
const integer = new Intl.NumberFormat('en-LK');

export const BUSINESS_TZ = 'Asia/Colombo';

/** LKR 1,234.50 */
export function formatLkr(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—';
  return lkr.format(cents / 100);
}

/** 1,234.50 (for dense tables where the column header carries the currency). */
export function formatAmount(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return '—';
  return amount.format(cents / 100);
}

/** 1.2M — for chart axes and KPI subtitles. */
export function formatCompact(cents: number): string {
  return compact.format(cents / 100);
}

export function formatNumber(n: number | null | undefined): string {
  return n === null || n === undefined ? '—' : integer.format(n);
}

export function formatPercent(n: number | null | undefined, digits = 2): string {
  return n === null || n === undefined ? '—' : `${n.toFixed(digits)}%`;
}

/**
 * Date-only values (due dates, value dates) are stored as UTC midnight; we
 * format the calendar date itself so it never shifts across time zones.
 */
export function formatDate(value: string | Date | null | undefined): string {
  if (!value) return '—';
  const iso = typeof value === 'string' ? value : value.toISOString();
  const [y, m, d] = iso.slice(0, 10).split('-');
  return y && m && d ? `${d}/${m}/${y}` : '—';
}

/** Timestamps (created/approved at) shown in Sri Lanka time. */
export function formatDateTime(value: string | Date | null | undefined): string {
  if (!value) return '—';
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: BUSINESS_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

/** Today's business date (YYYY-MM-DD) in Asia/Colombo. */
export function businessToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: BUSINESS_TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

/** "Good morning" / "Good afternoon" / "Good evening" by the business-time hour. */
export function greeting(now = new Date()): string {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: BUSINESS_TZ, hour: '2-digit', hourCycle: 'h23' }).format(now));
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

export function addDays(dateOnly: string, days: number): string {
  const d = new Date(`${dateOnly}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function startOfMonth(dateOnly: string): string {
  return `${dateOnly.slice(0, 7)}-01`;
}

export function humanize(code: string | null | undefined): string {
  if (!code) return '—';
  return code
    .toLowerCase()
    .split('_')
    .map((w, i) => (i === 0 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ');
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');
}

/** Approval limits use Number.MAX_SAFE_INTEGER to mean "no limit". */
export const UNLIMITED_CENTS = Number.MAX_SAFE_INTEGER;
export function formatLimit(cents: number | null | undefined): string {
  if (!cents) return '—';
  return cents >= UNLIMITED_CENTS ? 'Unlimited' : formatLkr(cents);
}
