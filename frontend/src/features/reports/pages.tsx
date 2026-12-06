import { useQuery } from '@tanstack/react-query';
import { Download, Loader2, Printer } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BranchFilter } from '@/components/common/branch-filter';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { QueryState } from '@/components/common/states';
import { StatCard } from '@/components/common/stat-card';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { NativeSelect } from '@/components/forms/native-select';
import { useCan } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, downloadFile } from '@/lib/api/http';
import { businessToday, formatAmount, formatDate, formatDateTime, formatLkr, formatNumber, humanize, startOfMonth } from '@/lib/format';
import { useActiveProducts, usePublicSettings, useUserLookup } from '@/features/shared/api';

type Row = Record<string, unknown>;
interface ReportBody {
  name: string;
  title: string;
  generatedAt: string;
  rows: Row[];
  totals: Record<string, number>;
  truncated: boolean;
  buckets?: Array<{ code: string; label: string; loans: number; principalOutstandingCents: number; arrearsAmountCents: number }>;
}
interface Col {
  header: string;
  cell: (r: Row) => React.ReactNode;
  money?: boolean;
  total?: string;
}

const get = (r: Row, path: string): unknown => path.split('.').reduce<unknown>((o, k) => (o && typeof o === 'object' ? (o as Row)[k] : undefined), r);
const text = (path: string) => (r: Row) => String(get(r, path) ?? '');
const date = (path: string) => (r: Row) => formatDate(get(r, path) as string);
const money = (path: string) => (r: Row) => formatAmount(Number(get(r, path) ?? 0));
const loanLink = (idPath: string, numberPath: string) => (r: Row) => (
  <Link to={`/loans/${String(get(r, idPath))}`} className="text-primary hover:underline">
    {String(get(r, numberPath) ?? '')}
  </Link>
);

const REPORTS: Record<string, { label: string; endpoint: string; range: boolean; bucket: boolean; columns: Col[] }> = {
  portfolio: {
    label: 'Loan portfolio',
    endpoint: '/reports/portfolio',
    range: false,
    bucket: true,
    columns: [
      { header: 'Loan', cell: loanLink('_id', 'loanNumber') },
      { header: 'Customer', cell: text('customerName') },
      { header: 'Branch', cell: text('branchId.code') },
      { header: 'Product', cell: text('product.name') },
      { header: 'Disbursed', cell: date('disbursementDate') },
      { header: 'Principal', cell: money('principalCents'), money: true, total: 'principalCents' },
      { header: 'Principal O/S', cell: money('principalOutstandingCents'), money: true, total: 'principalOutstandingCents' },
      { header: 'Total O/S', cell: money('totalOutstandingCents'), money: true, total: 'totalOutstandingCents' },
      { header: 'Arrears', cell: money('arrearsAmountCents'), money: true, total: 'arrearsAmountCents' },
      { header: 'DPD', cell: text('dpd'), money: true },
    ],
  },
  disbursements: {
    label: 'Disbursement register',
    endpoint: '/reports/disbursements',
    range: true,
    bucket: false,
    columns: [
      { header: 'Date', cell: date('date') },
      { header: 'Voucher', cell: text('disbursementNumber') },
      { header: 'Loan', cell: loanLink('loanId._id', 'loanId.loanNumber') },
      { header: 'Customer', cell: text('loanId.customerName') },
      { header: 'Branch', cell: text('branchId.code') },
      { header: 'Principal', cell: money('principalCents'), money: true, total: 'principalCents' },
      { header: 'Fees', cell: (r) => formatAmount(Number(r.processingFeeCents ?? 0) + Number(r.documentationFeeCents ?? 0)), money: true },
      { header: 'Net paid', cell: money('netAmountCents'), money: true, total: 'netAmountCents' },
      { header: 'Method', cell: (r) => humanize(String(r.paymentMethod)) },
    ],
  },
  collections: {
    label: 'Collection register',
    endpoint: '/reports/collections',
    range: true,
    bucket: false,
    columns: [
      { header: 'Date', cell: date('paymentDate') },
      { header: 'Receipt', cell: (r) => <Link to={`/repayments/${String(r._id)}`} className="text-primary hover:underline">{String(r.receiptNumber)}</Link> },
      { header: 'Loan', cell: text('loanNumber') },
      { header: 'Customer', cell: text('customerId.fullName') },
      { header: 'Branch', cell: text('branchId.code') },
      { header: 'Amount', cell: money('amountCents'), money: true, total: 'amountCents' },
      { header: 'Principal', cell: money('principalCents'), money: true, total: 'principalCents' },
      { header: 'Interest', cell: money('interestCents'), money: true, total: 'interestCents' },
      { header: 'Penalty', cell: money('penaltyCents'), money: true, total: 'penaltyCents' },
      { header: 'Status', cell: (r) => <StatusBadge status={String(r.status)} /> },
    ],
  },
  'arrears-ageing': {
    label: 'Arrears ageing',
    endpoint: '/reports/arrears-ageing',
    range: false,
    bucket: true,
    columns: [
      { header: 'Loan', cell: loanLink('_id', 'loanNumber') },
      { header: 'Customer', cell: text('customerName') },
      { header: 'Mobile', cell: text('customerId.mobile') },
      { header: 'Branch', cell: text('branchId.code') },
      { header: 'Principal O/S', cell: money('principalOutstandingCents'), money: true, total: 'principalOutstandingCents' },
      { header: 'Arrears', cell: money('arrearsAmountCents'), money: true, total: 'arrearsAmountCents' },
      { header: 'DPD', cell: text('dpd'), money: true },
      { header: 'Last paid', cell: date('lastPaymentDate') },
      { header: 'Collector', cell: text('collectionOfficerId.fullName') },
    ],
  },
};

const DISPLAY_LIMIT = 500;

export function ReportsPage() {
  const today = businessToday();
  const { values, set } = useListParams({ report: 'portfolio', from: startOfMonth(today), to: today });
  const canExport = useCan('reports.export');
  const products = useActiveProducts();
  const officers = useUserLookup('loans.read');
  const settings = usePublicSettings();
  const [exporting, setExporting] = useState(false);
  const def = REPORTS[values.report] ?? REPORTS.portfolio;
  const params = {
    branchId: values.branchId,
    productId: values.productId,
    officerId: values.officerId,
    ...(def.range ? { from: values.from, to: values.to } : {}),
    ...(def.bucket ? { bucket: values.bucket } : {}),
  };
  const query = useQuery({ queryKey: ['reports', values.report, params], queryFn: () => apiGet<ReportBody>(def.endpoint, params) });
  const exportCsv = async () => {
    setExporting(true);
    try {
      await downloadFile(def.endpoint, { ...params, format: 'csv' }, `${values.report}.csv`);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setExporting(false);
    }
  };
  return (
    <>
      <PageHeader
        title="Reports"
        actions={
          <div className="no-print flex gap-2">
            <Button variant="outline" onClick={() => window.print()}>
              <Printer /> Print
            </Button>
            {canExport && (
              <Button variant="outline" disabled={exporting} onClick={() => void exportCsv()}>
                {exporting ? <Loader2 className="animate-spin" /> : <Download />} Export CSV
              </Button>
            )}
          </div>
        }
      />
      <Tabs value={values.report} onValueChange={(report) => set({ report, bucket: null })}>
        <TabsList className="no-print mb-3">
          {Object.entries(REPORTS).map(([key, r]) => (
            <Can key={key} perform={key === 'collections' ? 'repayments.read' : 'loans.read'}>
              <TabsTrigger value={key}>{r.label}</TabsTrigger>
            </Can>
          ))}
        </TabsList>
      </Tabs>
      <div className="no-print mb-4 flex flex-col flex-wrap gap-2 sm:flex-row sm:items-end">
        {def.range && (
          <>
            <Field label="From">
              <Input type="date" className="sm:w-40" value={values.from} max={values.to} onChange={(e) => set({ from: e.target.value })} />
            </Field>
            <Field label="To">
              <Input type="date" className="sm:w-40" value={values.to} max={today} onChange={(e) => set({ to: e.target.value })} />
            </Field>
          </>
        )}
        <Field label="Product">
          <NativeSelect className="sm:w-48" value={values.productId ?? ''} placeholder="All products" onChange={(e) => set({ productId: e.target.value })} options={(products.data ?? []).map((p) => ({ value: p._id, label: p.name }))} />
        </Field>
        <Field label="Officer">
          <NativeSelect className="sm:w-48" value={values.officerId ?? ''} placeholder="All officers" onChange={(e) => set({ officerId: e.target.value })} options={(officers.data ?? []).map((u) => ({ value: u._id, label: u.fullName }))} />
        </Field>
        {def.bucket && (
          <Field label="Bucket">
            <NativeSelect
              className="sm:w-40"
              value={values.bucket ?? ''}
              placeholder="All buckets"
              onChange={(e) => set({ bucket: e.target.value })}
              options={(settings.data?.arrearsBuckets ?? []).filter((b) => values.report === 'portfolio' || b.code !== 'CURRENT').map((b) => ({ value: b.code, label: b.label }))}
            />
          </Field>
        )}
        <Field label="Branch">
          <BranchFilter value={values.branchId} onChange={(branchId) => set({ branchId })} />
        </Field>
      </div>
      <QueryState query={query}>
        {(rep) => {
          const shown = rep.rows.slice(0, DISPLAY_LIMIT);
          const moneyTotals = def.columns.filter((c) => c.total).slice(0, 3);
          return (
            <div className="space-y-4">
              <div className="print-only">
                <p className="text-lg font-semibold">
                  {settings.data?.company.name} · {rep.title}
                </p>
                <p className="text-sm">
                  {def.range ? `${formatDate(values.from)} – ${formatDate(values.to)} · ` : ''}generated {formatDateTime(rep.generatedAt)}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatCard label={values.report === 'collections' ? 'Receipts' : 'Records'} value={formatNumber(rep.totals.receipts ?? rep.totals.count ?? rep.rows.length)} hint={rep.totals.reversed ? `${rep.totals.reversed} reversed (excluded)` : undefined} />
                {moneyTotals.map((c) => (
                  <StatCard key={c.total} label={c.header} value={formatLkr(rep.totals[c.total!] ?? 0)} />
                ))}
              </div>
              {rep.buckets && (
                <Card>
                  <CardContent>
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Bucket</TableHead>
                          <TableHead className="text-right">Loans</TableHead>
                          <TableHead className="text-right">Principal O/S</TableHead>
                          <TableHead className="text-right">Arrears</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="tabular">
                        {rep.buckets.map((b) => (
                          <TableRow key={b.code}>
                            <TableCell>
                              <StatusBadge status={b.code} label={b.label} />
                            </TableCell>
                            <TableCell className="text-right">{formatNumber(b.loans)}</TableCell>
                            <TableCell className="text-right">{formatLkr(b.principalOutstandingCents)}</TableCell>
                            <TableCell className="text-right">{formatLkr(b.arrearsAmountCents)}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </CardContent>
                </Card>
              )}
              {(rep.truncated || rep.rows.length > DISPLAY_LIMIT) && (
                <Alert>
                  <AlertDescription>
                    {rep.truncated ? 'The report hit the 20,000-row limit; narrow the filters. ' : ''}
                    Showing the first {formatNumber(Math.min(DISPLAY_LIMIT, rep.rows.length))} of {formatNumber(rep.rows.length)} rows. {canExport ? 'Export CSV for the full list.' : ''}
                  </AlertDescription>
                </Alert>
              )}
              <div className="overflow-x-auto rounded-lg border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      {def.columns.map((c) => (
                        <TableHead key={c.header} className={c.money ? 'text-right' : undefined}>
                          {c.header}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody className="tabular">
                    {shown.length ? (
                      shown.map((r, i) => (
                        <TableRow key={String(r._id ?? i)} className={r.status === 'REVERSED' ? 'opacity-60' : undefined}>
                          {def.columns.map((c) => (
                            <TableCell key={c.header} className={c.money ? 'text-right' : undefined}>
                              {c.cell(r)}
                            </TableCell>
                          ))}
                        </TableRow>
                      ))
                    ) : (
                      <TableRow>
                        <TableCell colSpan={def.columns.length} className="py-10 text-center text-muted-foreground">
                          No records for these filters
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>
          );
        }}
      </QueryState>
    </>
  );
}
