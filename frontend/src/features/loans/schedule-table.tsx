import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { formatAmount, formatDate, formatLkr } from '@/lib/format';
import type { CalculationResult } from './api';

/** Projected repayment schedule (calculator / application preview). */
export function ScheduleTable({ result, maxHeight = 'max-h-96' }: { result: CalculationResult; maxHeight?: string }) {
  return (
    <div className={`${maxHeight} overflow-auto rounded-lg border`}>
      <Table>
        <TableHeader className="sticky top-0 bg-card">
          <TableRow>
            <TableHead className="w-12">#</TableHead>
            <TableHead>Due date</TableHead>
            <TableHead className="text-right">Opening</TableHead>
            <TableHead className="text-right">Principal</TableHead>
            <TableHead className="text-right">Interest</TableHead>
            <TableHead className="text-right">Installment</TableHead>
            <TableHead className="text-right">Closing</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody className="tabular">
          {result.rows.map((r) => (
            <TableRow key={r.installmentNo}>
              <TableCell>{r.installmentNo}</TableCell>
              <TableCell>{formatDate(r.dueDate)}</TableCell>
              <TableCell className="text-right">{formatAmount(r.openingBalanceCents)}</TableCell>
              <TableCell className="text-right">{formatAmount(r.principalCents)}</TableCell>
              <TableCell className="text-right">{formatAmount(r.interestCents)}</TableCell>
              <TableCell className="text-right font-medium">{formatAmount(r.totalCents)}</TableCell>
              <TableCell className="text-right">{formatAmount(r.closingBalanceCents)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
        <TableFooter className="tabular">
          <TableRow>
            <TableCell colSpan={3}>Total</TableCell>
            <TableCell className="text-right">{formatAmount(result.rows.reduce((t, r) => t + r.principalCents, 0))}</TableCell>
            <TableCell className="text-right">{formatAmount(result.totalInterestCents)}</TableCell>
            <TableCell className="text-right">{formatLkr(result.totalPayableCents)}</TableCell>
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}

export function ScheduleSummary({ result }: { result: CalculationResult }) {
  const items = [
    { label: result.terms.repaymentFrequency === 'WEEKLY' ? 'Weekly installment' : 'Monthly installment', value: formatLkr(result.installmentCents), strong: true },
    { label: 'Total interest', value: formatLkr(result.totalInterestCents) },
    { label: 'Total payable', value: formatLkr(result.totalPayableCents) },
    { label: 'Fees deducted', value: formatLkr(result.fees.totalFeesCents) },
    { label: 'Net to customer', value: formatLkr(result.fees.netDisbursementCents) },
    { label: 'First / last due', value: `${formatDate(result.firstDueDate)} – ${formatDate(result.maturityDate)}` },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
      {items.map((i) => (
        <div key={i.label} className="rounded-lg border bg-muted/30 px-3 py-2">
          <dt className="text-xs text-muted-foreground">{i.label}</dt>
          <dd className={`tabular ${i.strong ? 'text-lg font-semibold' : 'font-medium'}`}>{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}
