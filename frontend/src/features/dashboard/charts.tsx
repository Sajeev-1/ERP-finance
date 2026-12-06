import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatCompact, formatLkr, formatNumber } from '@/lib/format';

const AXIS = { fontSize: 11, fill: 'var(--muted-foreground)' };
const GRID = 'var(--border)';
export const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleString('en-GB', { month: 'short', year: '2-digit', timeZone: 'UTC' });

/** Series identity: the validated categorical slots, in fixed order. */
export const TREND_SERIES = [
  { key: 'disbursedCents', name: 'Disbursed', color: 'var(--series-1)' },
  { key: 'collectedCents', name: 'Collected', color: 'var(--series-2)' },
] as const;

function TooltipBox({ title, rows }: { title: string; rows: Array<{ label: string; value: string; color?: string }> }) {
  return (
    <div className="rounded-xl border bg-popover px-3 py-2.5 text-xs shadow-elevated">
      <p className="mb-1.5 font-medium text-popover-foreground">{title}</p>
      {rows.map((r) => (
        <p key={r.label} className="flex items-center gap-2 py-0.5 text-muted-foreground">
          {r.color && <span className="size-2.5 rounded-[3px]" style={{ background: r.color }} aria-hidden />}
          <span>{r.label}</span>
          <span className="tabular ml-auto pl-4 font-medium text-popover-foreground">{r.value}</span>
        </p>
      ))}
    </div>
  );
}

export interface TrendPoint {
  month: string;
  disbursedCents: number;
  collectedCents: number;
}

export function TrendTable({ data }: { data: TrendPoint[] }) {
  return (
    <div className="max-h-72 overflow-y-auto rounded-xl border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Month</TableHead>
            <TableHead className="text-right">Disbursed</TableHead>
            <TableHead className="text-right">Collected</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {data.map((d) => (
            <TableRow key={d.month}>
              <TableCell>{monthLabel(d.month)}</TableCell>
              <TableCell className="tabular text-right">{formatLkr(d.disbursedCents)}</TableCell>
              <TableCell className="tabular text-right">{formatLkr(d.collectedCents)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

/** Disbursed vs collected per month: two series on one LKR axis. The legend lives in the card header. */
export function TrendChart({ data }: { data: TrendPoint[] }) {
  return (
    <div className="h-72" role="img" aria-label="Monthly disbursements and collections for the last 12 months">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} barGap={2} barCategoryGap="24%" margin={{ top: 8, right: 4, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={GRID} />
          <XAxis dataKey="month" tickFormatter={monthLabel} tick={AXIS} axisLine={false} tickLine={false} tickMargin={8} />
          <YAxis tickFormatter={(v: number) => formatCompact(v)} tick={AXIS} axisLine={false} tickLine={false} width={48} />
          <Tooltip
            cursor={{ fill: 'var(--muted)', opacity: 0.7, radius: 6 }}
            content={({ active, payload, label }) =>
              active && payload?.length ? <TooltipBox title={monthLabel(String(label))} rows={payload.map((p) => ({ label: String(p.name), value: formatLkr(Number(p.value)), color: String(p.color) }))} /> : null
            }
          />
          {TREND_SERIES.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.name} fill={s.color} radius={[4, 4, 0, 0]} maxBarSize={18} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Single-series horizontal bars (e.g. outstanding by product or by arrears bucket). */
export function HorizontalBars({ data, valueLabel, ariaLabel }: { data: Array<{ name: string; value: number; count?: number }>; valueLabel: string; ariaLabel: string }) {
  const height = Math.max(120, data.length * 40 + 24);
  return (
    <div style={{ height }} role="img" aria-label={ariaLabel}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 56, left: 0, bottom: 0 }} barCategoryGap={10}>
          <CartesianGrid horizontal={false} stroke={GRID} />
          <XAxis type="number" tickFormatter={(v: number) => formatCompact(v)} tick={AXIS} axisLine={false} tickLine={false} />
          <YAxis type="category" dataKey="name" tick={{ ...AXIS, fill: 'var(--foreground)' }} axisLine={false} tickLine={false} width={130} />
          <Tooltip
            cursor={{ fill: 'var(--muted)', opacity: 0.7, radius: 6 }}
            content={({ active, payload }) => {
              const p = payload?.[0]?.payload as { name: string; value: number; count?: number } | undefined;
              return active && p ? <TooltipBox title={p.name} rows={[{ label: valueLabel, value: formatLkr(p.value) }, ...(p.count !== undefined ? [{ label: 'Loans', value: formatNumber(p.count) }] : [])]} /> : null;
            }}
          />
          <Bar
            dataKey="value"
            name={valueLabel}
            fill="var(--series-1)"
            radius={[0, 4, 4, 0]}
            maxBarSize={18}
            label={{ position: 'right', formatter: (v: unknown) => formatCompact(Number(v)), fontSize: 11, fill: 'var(--muted-foreground)' }}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
