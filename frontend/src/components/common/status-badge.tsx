import { Badge } from '@/components/ui/badge';
import { humanize } from '@/lib/format';
import { cn } from '@/lib/utils';

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'primary';

/** Soft tinted pills with a status dot; colour is never the only cue (the label is always shown). */
const TONES: Record<Tone, string> = {
  neutral: 'bg-muted text-muted-foreground ring-border dark:bg-foreground/5',
  info: 'bg-sky-50 text-sky-700 ring-sky-600/15 dark:bg-sky-400/10 dark:text-sky-300 dark:ring-sky-400/20',
  primary: 'bg-indigo-50 text-indigo-700 ring-indigo-600/15 dark:bg-indigo-400/10 dark:text-indigo-300 dark:ring-indigo-400/20',
  success: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15 dark:bg-emerald-400/10 dark:text-emerald-300 dark:ring-emerald-400/20',
  warning: 'bg-amber-50 text-amber-800 ring-amber-600/20 dark:bg-amber-400/10 dark:text-amber-300 dark:ring-amber-400/20',
  danger: 'bg-rose-50 text-rose-700 ring-rose-600/15 dark:bg-rose-400/10 dark:text-rose-300 dark:ring-rose-400/20',
};

const STATUS_TONE: Record<string, Tone> = {
  ACTIVE: 'success',
  INACTIVE: 'neutral',
  BLACKLISTED: 'danger',
  DECEASED: 'neutral',
  DRAFT: 'neutral',
  SUBMITTED: 'info',
  UNDER_REVIEW: 'primary',
  RECOMMENDED: 'primary',
  APPROVED: 'success',
  REJECTED: 'danger',
  RETURNED: 'warning',
  DISBURSED: 'success',
  CANCELLED: 'neutral',
  PENDING: 'warning',
  VERIFIED: 'success',
  PENDING_APPROVAL: 'info',
  POSTED: 'success',
  REVERSED: 'danger',
  CLOSED: 'neutral',
  OPEN: 'success',
  PAID: 'success',
  PARTIAL: 'warning',
  OVERDUE: 'danger',
  KEPT: 'success',
  BROKEN: 'danger',
  SUPERSEDED: 'neutral',
  NEW: 'info',
  CONTACTED: 'primary',
  FOLLOW_UP: 'warning',
  CONVERTED: 'success',
  CURRENT: 'success',
  DPD_1_30: 'warning',
  DPD_31_60: 'warning',
  DPD_61_90: 'danger',
  DPD_90_PLUS: 'danger',
  LOW: 'success',
  MEDIUM: 'warning',
  HIGH: 'danger',
  SUCCESS: 'success',
  FAILURE: 'danger',
  COMPLETED: 'success',
  FAILED: 'danger',
  RUNNING: 'info',
  SUSPENDED: 'warning',
  RESIGNED: 'neutral',
  TERMINATED: 'danger',
  PRESENT: 'success',
  ABSENT: 'danger',
  HALF_DAY: 'warning',
  HOLIDAY: 'neutral',
  LEAVE: 'info',
};

export function StatusBadge({ status, label, tone, className }: { status: string | null | undefined; label?: string; tone?: Tone; className?: string }) {
  if (!status) return <span className="text-muted-foreground">—</span>;
  return (
    <Badge variant="outline" className={cn('gap-1.5 border-0 py-0.5 pr-2 pl-1.5 font-medium whitespace-nowrap ring-1 ring-inset', TONES[tone ?? STATUS_TONE[status] ?? 'neutral'], className)}>
      <span className="size-1.5 rounded-full bg-current opacity-80" aria-hidden />
      {label ?? humanize(status)}
    </Badge>
  );
}
