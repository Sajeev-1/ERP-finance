import type { ReactNode } from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { useNavigate } from 'react-router';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { EmptyState, ErrorState } from '@/components/common/states';
import { formatNumber } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { PageMeta } from '@/types/api';

export interface Column<T> {
  key: string;
  header: ReactNode;
  cell: (row: T) => ReactNode;
  /** Server-side sort field (omit for unsortable columns). */
  sortKey?: string;
  align?: 'left' | 'right' | 'center';
  className?: string;
  /** Hide on small screens (card view shows primary columns only). */
  hideOnMobile?: boolean;
  footer?: ReactNode;
}

interface Props<T> {
  columns: Column<T>[];
  rows: T[] | undefined;
  rowKey: (row: T) => string;
  loading?: boolean;
  error?: unknown;
  onRetry?: () => void;
  meta?: PageMeta;
  onPageChange?: (page: number) => void;
  sort?: string;
  onSortChange?: (sort: string) => void;
  rowHref?: (row: T) => string;
  empty?: ReactNode;
  dense?: boolean;
  showFooter?: boolean;
  rowClassName?: (row: T) => string | undefined;
  /** Alternative to rowHref for rows that open a panel instead of a page. */
  onRowClick?: (row: T) => void;
}

/** Server-driven table: pagination and sorting are delegated to the API. */
export function DataTable<T>({ columns, rows, rowKey, loading, error, onRetry, meta, onPageChange, sort, onSortChange, rowHref, empty, dense, showFooter, rowClassName, onRowClick }: Props<T>) {
  const navigate = useNavigate();
  if (error) return <ErrorState error={error} onRetry={onRetry} />;

  const sortState = (key?: string) => {
    if (!key || !sort) return null;
    if (sort === key) return 'asc';
    if (sort === `-${key}`) return 'desc';
    return null;
  };
  const toggleSort = (key: string) => {
    const s = sortState(key);
    onSortChange?.(s === 'desc' ? key : `-${key}`);
  };
  const align = (a?: string) => (a === 'right' ? 'text-right' : a === 'center' ? 'text-center' : 'text-left');

  return (
    <div className="space-y-3">
      <div data-slot="data-table" className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-card">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/50 hover:bg-muted/50 dark:bg-foreground/[0.03]">
              {columns.map((c) => {
                const s = sortState(c.sortKey);
                return (
                  <TableHead key={c.key} className={cn(align(c.align), c.hideOnMobile && 'hidden md:table-cell', c.className)} aria-sort={s === 'asc' ? 'ascending' : s === 'desc' ? 'descending' : undefined}>
                    {c.sortKey && onSortChange ? (
                      <button type="button" onClick={() => toggleSort(c.sortKey!)} className={cn('inline-flex items-center gap-1 uppercase hover:text-foreground', c.align === 'right' && 'flex-row-reverse')}>
                        {c.header}
                        {s === 'asc' ? <ArrowUp className="size-3" /> : s === 'desc' ? <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                      </button>
                    ) : (
                      c.header
                    )}
                  </TableHead>
                );
              })}
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && !rows?.length
              ? Array.from({ length: 6 }, (_, i) => (
                  <TableRow key={i}>
                    {columns.map((c) => (
                      <TableCell key={c.key} className={cn(c.hideOnMobile && 'hidden md:table-cell')}>
                        <Skeleton className="h-4 w-full max-w-40" />
                      </TableCell>
                    ))}
                  </TableRow>
                ))
              : rows?.map((row) => {
                  const href = rowHref?.(row);
                  const open = href ? () => navigate(href) : onRowClick ? () => onRowClick(row) : undefined;
                  return (
                    <TableRow
                      key={rowKey(row)}
                      className={cn(open && 'cursor-pointer', rowClassName?.(row))}
                      onClick={open ? (e) => (href && (e.metaKey || e.ctrlKey) ? window.open(href, '_blank') : open()) : undefined}
                      onKeyDown={open ? (e) => e.key === 'Enter' && e.target === e.currentTarget && open() : undefined}
                      tabIndex={open ? 0 : undefined}
                    >
                      {columns.map((c) => (
                        <TableCell key={c.key} className={cn(dense ? 'py-1.5' : 'py-3', align(c.align), c.align === 'right' && 'tabular', c.hideOnMobile && 'hidden md:table-cell', c.className)}>
                          {c.cell(row)}
                        </TableCell>
                      ))}
                    </TableRow>
                  );
                })}
          </TableBody>
          {showFooter && rows?.length ? (
            <TableFooter>
              <TableRow>
                {columns.map((c) => (
                  <TableCell key={c.key} className={cn('tabular font-semibold', align(c.align), c.hideOnMobile && 'hidden md:table-cell')}>
                    {c.footer}
                  </TableCell>
                ))}
              </TableRow>
            </TableFooter>
          ) : null}
        </Table>
        {!loading && rows && rows.length === 0 ? <div className="p-3">{empty ?? <EmptyState title="No records found" description="Try changing the filters." />}</div> : null}
      </div>
      {meta && onPageChange && meta.total > 0 ? (
        <div className="no-print flex flex-wrap items-center justify-between gap-2 px-1 text-sm text-muted-foreground">
          <span>
            Showing <span className="font-medium text-foreground tabular">{formatNumber((meta.page - 1) * meta.limit + 1)}–{formatNumber(Math.min(meta.page * meta.limit, meta.total))}</span> of{' '}
            <span className="font-medium text-foreground tabular">{formatNumber(meta.total)}</span>
          </span>
          <div className="flex items-center gap-1.5">
            <Button variant="outline" size="icon-sm" onClick={() => onPageChange(meta.page - 1)} disabled={meta.page <= 1} aria-label="Previous page">
              <ChevronLeft />
            </Button>
            <span className="tabular rounded-lg border bg-card px-3 py-1 text-xs font-medium text-foreground">
              {meta.page} / {meta.pages}
            </span>
            <Button variant="outline" size="icon-sm" onClick={() => onPageChange(meta.page + 1)} disabled={meta.page >= meta.pages} aria-label="Next page">
              <ChevronRight />
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
