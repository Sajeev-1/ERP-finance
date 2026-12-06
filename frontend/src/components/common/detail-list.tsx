import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

export function DetailList({ items, columns = 2, className }: { items: Array<{ label: string; value: ReactNode; full?: boolean } | false | null | undefined>; columns?: 1 | 2 | 3 | 4; className?: string }) {
  const cols = { 1: 'sm:grid-cols-1', 2: 'sm:grid-cols-2', 3: 'sm:grid-cols-3', 4: 'sm:grid-cols-2 lg:grid-cols-4' }[columns];
  return (
    <dl className={cn('grid grid-cols-1 gap-x-8 gap-y-4', cols, className)}>
      {items.filter(Boolean).map((item) => {
        const i = item as { label: string; value: ReactNode; full?: boolean };
        return (
          <div key={i.label} className={cn('min-w-0', i.full && 'sm:col-span-full')}>
            <dt className="text-xs font-medium text-muted-foreground">{i.label}</dt>
            <dd className="mt-1 text-sm font-medium break-words text-foreground">{i.value ?? '—'}</dd>
          </div>
        );
      })}
    </dl>
  );
}
