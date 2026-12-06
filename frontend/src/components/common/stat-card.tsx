import type { ReactNode } from 'react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

type Tone = 'default' | 'success' | 'warning' | 'danger';

const ICON_TONE: Record<Tone, string> = {
  default: 'bg-accent text-accent-foreground',
  success: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-400/10 dark:text-emerald-300',
  warning: 'bg-amber-50 text-amber-600 dark:bg-amber-400/10 dark:text-amber-300',
  danger: 'bg-rose-50 text-rose-600 dark:bg-rose-400/10 dark:text-rose-300',
};
const VALUE_TONE: Record<Tone, string> = {
  default: '',
  success: 'text-emerald-700 dark:text-emerald-400',
  warning: 'text-amber-700 dark:text-amber-400',
  danger: 'text-rose-700 dark:text-rose-400',
};

/**
 * KPI tile. `featured` renders the headline figure on the brand gradient.
 * The figure shrinks with its card (container query) and wraps rather than hiding digits.
 */
export function StatCard({ label, value, hint, icon, tone = 'default', featured, footer, className }: { label: string; value: ReactNode; hint?: ReactNode; icon?: ReactNode; tone?: Tone; featured?: boolean; footer?: ReactNode; className?: string }) {
  return (
    <Card className={cn('group relative gap-0 overflow-hidden py-0 transition-shadow hover:shadow-elevated', featured && 'border-transparent bg-hero text-white', className)}>
      {featured ? <div className="bg-dot-grid pointer-events-none absolute inset-0 text-white opacity-[0.07]" aria-hidden /> : null}
      <div className="relative flex h-full flex-col gap-3 p-5">
        <div className="flex items-center gap-2.5">
          {icon ? <div className={cn('flex size-9 shrink-0 items-center justify-center rounded-xl [&_svg]:size-[18px]', featured ? 'bg-white/15 text-white ring-1 ring-white/20' : ICON_TONE[tone])}>{icon}</div> : null}
          <p className={cn('text-[13px] font-medium', featured ? 'text-white/80' : 'text-muted-foreground')}>{label}</p>
        </div>
        <div className="@container min-w-0 space-y-1">
          <p className={cn('tabular font-display text-xl font-semibold tracking-tight break-words @[13rem]:text-2xl @[18rem]:text-[1.75rem]', featured ? 'text-white' : VALUE_TONE[tone])}>{value}</p>
          {hint ? <div className={cn('text-xs', featured ? 'text-white/75 [&_a]:text-white' : 'text-muted-foreground')}>{hint}</div> : null}
        </div>
        {footer ? <div className="mt-auto">{footer}</div> : null}
      </div>
    </Card>
  );
}
