import { useQuery } from '@tanstack/react-query';
import { AlertTriangle, Calculator, CalendarClock, PieChart, Printer, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { BranchFilter } from '@/components/common/branch-filter';
import { DetailList } from '@/components/common/detail-list';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { ErrorState, QueryState, Spinner } from '@/components/common/states';
import { StatCard } from '@/components/common/stat-card';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useCan } from '@/hooks/use-auth';
import { useDebounce } from '@/hooks/use-debounce';
import { useListParams } from '@/hooks/use-list-params';
import { apiGet, apiList } from '@/lib/api/http';
import { businessToday, formatAmount, formatDate, formatLkr, formatPercent, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { LoanCollectionsPanel } from '@/features/collections/pages';
import { DocumentsPanel } from '@/features/documents/documents-panel';
import { RepaymentDialog } from '@/features/repayments/pages';
import { useActiveProducts, usePublicSettings } from '@/features/shared/api';
import { calculate, idOf, refName, type Loan, type LoanInstallment, type Receipt } from './api';
import { ScheduleSummary, ScheduleTable } from './schedule-table';

const freqUnit = (f: string) => (f === 'WEEKLY' ? 'weeks' : 'months');

// ── Calculator ───────────────────────────────────────────────────────────

export function CalculatorPage() {
  const products = useActiveProducts();
  const [mode, setMode] = useState<'product' | 'custom'>('product');
  const [productId, setProductId] = useState('');
  const [amount, setAmount] = useState<number | null>(50_000_000);
  const [tenure, setTenure] = useState('24');
  const [rate, setRate] = useState('24');
  const [method, setMethod] = useState('REDUCING_BALANCE');
  const [frequency, setFrequency] = useState('MONTHLY');
  const [date, setDate] = useState(businessToday());
  const input = useDebounce(
    mode === 'product'
      ? { productId, principalCents: amount ?? 0, tenure: Number(tenure), disbursementDate: date }
      : { principalCents: amount ?? 0, tenure: Number(tenure), annualInterestRate: Number(rate), interestMethod: method, repaymentFrequency: frequency, disbursementDate: date },
    350,
  );
  // Judge readiness from the debounced input that is actually sent, not the live mode (they differ for 350 ms after a switch).
  const ready = (input.principalCents ?? 0) > 0 && input.tenure > 0 && ('productId' in input ? !!input.productId : true);
  const query = useQuery({ queryKey: ['loans', 'calculator', input], queryFn: () => calculate(input), enabled: ready, retry: false });
  const product = products.data?.find((p) => p._id === productId);
  return (
    <>
      <PageHeader title="Loan calculator" description="Installment and amortisation schedule for flat or reducing-balance loans" />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="h-fit">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Calculator className="size-4" /> Terms
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-2 gap-1 rounded-xl bg-muted p-1 text-sm dark:bg-foreground/5" role="tablist">
              {(['product', 'custom'] as const).map((m) => (
                <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => setMode(m)} className={cn('rounded-lg px-2 py-1.5 font-medium text-muted-foreground transition-colors hover:text-foreground', mode === m && 'bg-card text-foreground shadow-card dark:bg-foreground/10')}>
                  {m === 'product' ? 'Use a product' : 'Custom terms'}
                </button>
              ))}
            </div>
            {mode === 'product' ? (
              <Field label="Product" hint={product ? `${product.annualInterestRate}% p.a. ${humanize(product.interestMethod).toLowerCase()} · ${formatLkr(product.minAmountCents)}–${formatLkr(product.maxAmountCents)}` : undefined}>
                <NativeSelect value={productId} onChange={(e) => setProductId(e.target.value)} placeholder="Select…" options={(products.data ?? []).map((p) => ({ value: p._id, label: p.name }))} />
              </Field>
            ) : (
              <>
                <Field label="Annual interest rate (%)">
                  <Input type="number" step="0.01" min={0} value={rate} onChange={(e) => setRate(e.target.value)} />
                </Field>
                <Field label="Interest method">
                  <NativeSelect value={method} onChange={(e) => setMethod(e.target.value)} options={toOptions(['REDUCING_BALANCE', 'FLAT'], humanize)} />
                </Field>
                <Field label="Frequency">
                  <NativeSelect value={frequency} onChange={(e) => setFrequency(e.target.value)} options={toOptions(['MONTHLY', 'WEEKLY'], humanize)} />
                </Field>
              </>
            )}
            <Field label="Loan amount">
              <MoneyInput value={amount} onChange={setAmount} />
            </Field>
            <Field label={`Tenure (${freqUnit(mode === 'product' ? (product?.repaymentFrequency ?? 'MONTHLY') : frequency)})`}>
              <Input type="number" min={1} value={tenure} onChange={(e) => setTenure(e.target.value)} />
            </Field>
            <Field label="Disbursement date">
              <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
          </CardContent>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Schedule</CardTitle>
            {query.data && (
              <Button variant="outline" size="sm" className="no-print" onClick={() => window.print()}>
                <Printer /> Print
              </Button>
            )}
          </CardHeader>
          <CardContent className="space-y-3">
            {!ready ? (
              <p className="text-sm text-muted-foreground">Enter the terms to see the schedule.</p>
            ) : query.isFetching && !query.data ? (
              <Spinner label="Calculating…" />
            ) : query.error ? (
              <ErrorState error={query.error} />
            ) : query.data ? (
              <>
                <ScheduleSummary result={query.data} />
                <ScheduleTable result={query.data} maxHeight="max-h-[60svh] print:max-h-none" />
              </>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

// ── Loans list ───────────────────────────────────────────────────────────

type LoanRow = Pick<Loan, '_id' | 'loanNumber' | 'customerName' | 'customerNumber' | 'principalCents' | 'totalOutstandingCents' | 'arrearsAmountCents' | 'dpd' | 'arrearsBucket' | 'status' | 'disbursementDate' | 'nextDueDate'> & {
  product: { name: string };
  branchId: { code: string };
};

export function LoansPage() {
  const { values, set } = useListParams({ status: 'ACTIVE' });
  const settings = usePublicSettings();
  const products = useActiveProducts();
  const query = useQuery({ queryKey: ['loans', 'list', values], queryFn: () => apiList<LoanRow>('/loans', values) });
  const columns: Column<LoanRow>[] = [
    { key: 'no', header: 'Loan', sortKey: 'loanNumber', cell: (r) => <span className="font-medium">{r.loanNumber}</span> },
    { key: 'customer', header: 'Customer', cell: (r) => r.customerName },
    { key: 'product', header: 'Product', cell: (r) => r.product.name, hideOnMobile: true },
    { key: 'date', header: 'Disbursed', sortKey: 'disbursementDate', cell: (r) => formatDate(r.disbursementDate), hideOnMobile: true },
    { key: 'principal', header: 'Principal', align: 'right', sortKey: 'principalCents', cell: (r) => formatLkr(r.principalCents), hideOnMobile: true },
    { key: 'os', header: 'Outstanding', align: 'right', sortKey: 'totalOutstandingCents', cell: (r) => formatLkr(r.totalOutstandingCents) },
    { key: 'next', header: 'Next due', sortKey: 'nextDueDate', cell: (r) => formatDate(r.nextDueDate), hideOnMobile: true },
    { key: 'dpd', header: 'DPD', align: 'right', sortKey: 'dpd', cell: (r) => <span className={r.dpd > 0 ? 'font-semibold text-destructive' : ''}>{r.dpd}</span> },
    { key: 'branch', header: 'Branch', cell: (r) => r.branchId?.code, hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => (r.status === 'CLOSED' ? <StatusBadge status="CLOSED" /> : <StatusBadge status={r.arrearsBucket} label={settings.data?.arrearsBuckets.find((b) => b.code === r.arrearsBucket)?.label} />) },
  ];
  return (
    <>
      <PageHeader title="Loan accounts" />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Loan number or customer">
        <NativeSelect className="sm:w-32" value={values.status ?? ''} onChange={(e) => set({ status: e.target.value })} placeholder="All" options={toOptions(['ACTIVE', 'CLOSED'], humanize)} />
        <NativeSelect className="sm:w-40" value={values.arrearsBucket ?? ''} onChange={(e) => set({ arrearsBucket: e.target.value })} placeholder="Any bucket" options={(settings.data?.arrearsBuckets ?? []).map((b) => ({ value: b.code, label: b.label }))} />
        <NativeSelect className="sm:w-44" value={values.productId ?? ''} onChange={(e) => set({ productId: e.target.value })} placeholder="All products" options={(products.data ?? []).map((p) => ({ value: p._id, label: p.name }))} />
        <BranchFilter value={values.branchId} onChange={(branchId) => set({ branchId })} />
      </TableToolbar>
      <DataTable
        columns={columns}
        rows={query.data?.items}
        rowKey={(r) => r._id}
        loading={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        meta={query.data?.meta}
        onPageChange={(page) => set({ page }, false)}
        sort={values.sort}
        onSortChange={(sort) => set({ sort })}
        rowHref={(r) => `/loans/${r._id}`}
      />
    </>
  );
}

// ── Loan detail ──────────────────────────────────────────────────────────

function InstallmentsTab({ loanId }: { loanId: string }) {
  const query = useQuery({ queryKey: ['loans', loanId, 'schedule'], queryFn: () => apiGet<LoanInstallment[]>(`/loans/${loanId}/schedule`) });
  return (
    <QueryState query={query}>
      {(rows) => {
        const sum = (k: keyof LoanInstallment) => rows.reduce((t, r) => t + Number(r[k] ?? 0), 0);
        return (
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>#</TableHead>
                  <TableHead>Due</TableHead>
                  <TableHead className="text-right">Principal</TableHead>
                  <TableHead className="text-right">Interest</TableHead>
                  <TableHead className="text-right">Penalty</TableHead>
                  <TableHead className="text-right">Paid</TableHead>
                  <TableHead className="text-right">Balance due</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular">
                {rows.map((r) => {
                  const due = r.principalDueCents + r.interestDueCents + r.penaltyChargedCents;
                  const paid = r.principalPaidCents + r.interestPaidCents + r.penaltyPaidCents;
                  return (
                    <TableRow key={r._id} className={r.status === 'OVERDUE' ? 'bg-destructive/5' : undefined}>
                      <TableCell>{r.installmentNo}</TableCell>
                      <TableCell>{formatDate(r.dueDate)}</TableCell>
                      <TableCell className="text-right">{formatAmount(r.principalDueCents)}</TableCell>
                      <TableCell className="text-right">{formatAmount(r.interestDueCents)}</TableCell>
                      <TableCell className="text-right">{r.penaltyChargedCents ? formatAmount(r.penaltyChargedCents) : '—'}</TableCell>
                      <TableCell className="text-right">{formatAmount(paid)}</TableCell>
                      <TableCell className="text-right font-medium">{formatAmount(due - paid)}</TableCell>
                      <TableCell>
                        <StatusBadge status={r.status} />
                        {r.paidAt && <span className="ml-1 text-xs text-muted-foreground">{formatDate(r.paidAt)}</span>}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
              <TableFooter className="tabular">
                <TableRow>
                  <TableCell colSpan={2}>Total</TableCell>
                  <TableCell className="text-right">{formatAmount(sum('principalDueCents'))}</TableCell>
                  <TableCell className="text-right">{formatAmount(sum('interestDueCents'))}</TableCell>
                  <TableCell className="text-right">{formatAmount(sum('penaltyChargedCents'))}</TableCell>
                  <TableCell className="text-right">{formatAmount(sum('principalPaidCents') + sum('interestPaidCents') + sum('penaltyPaidCents'))}</TableCell>
                  <TableCell className="text-right">{formatAmount(sum('principalDueCents') + sum('interestDueCents') + sum('penaltyChargedCents') - sum('principalPaidCents') - sum('interestPaidCents') - sum('penaltyPaidCents'))}</TableCell>
                  <TableCell />
                </TableRow>
              </TableFooter>
            </Table>
          </div>
        );
      }}
    </QueryState>
  );
}

function ReceiptsTab({ loanId }: { loanId: string }) {
  const query = useQuery({ queryKey: ['loans', loanId, 'receipts'], queryFn: () => apiGet<Receipt[]>(`/loans/${loanId}/receipts`) });
  const columns: Column<Receipt>[] = [
    { key: 'no', header: 'Receipt', cell: (r) => <span className="font-medium">{r.receiptNumber}</span> },
    { key: 'date', header: 'Date', cell: (r) => formatDate(r.paymentDate) },
    { key: 'method', header: 'Method', cell: (r) => humanize(r.paymentMethod), hideOnMobile: true },
    { key: 'amount', header: 'Amount', align: 'right', cell: (r) => <span className={r.status === 'REVERSED' ? 'line-through opacity-60' : ''}>{formatAmount(r.amountCents)}</span> },
    { key: 'p', header: 'Principal', align: 'right', cell: (r) => formatAmount(r.principalCents), hideOnMobile: true },
    { key: 'i', header: 'Interest', align: 'right', cell: (r) => formatAmount(r.interestCents), hideOnMobile: true },
    { key: 'pen', header: 'Penalty', align: 'right', cell: (r) => formatAmount(r.penaltyCents), hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return <DataTable columns={columns} rows={query.data} rowKey={(r) => r._id} loading={query.isPending} error={query.error} rowHref={(r) => `/repayments/${r._id}`} />;
}

interface Statement {
  loan: { loanNumber: string; customerName: string; customerNumber: string; product: string; principalCents: number; disbursementDate: string; maturityDate: string; status: string };
  lines: Array<{ date: string; type: string; reference: string; description: string; debitCents: number; creditCents: number; principalCents: number; interestCents: number; penaltyCents: number; principalBalanceCents: number }>;
  summary: { totalPaidCents: number; principalOutstandingCents: number; interestOutstandingCents: number; penaltyOutstandingCents: number; totalOutstandingCents: number; arrearsAmountCents: number; dpd: number };
}

function StatementTab({ loanId }: { loanId: string }) {
  const query = useQuery({ queryKey: ['loans', loanId, 'statement'], queryFn: () => apiGet<Statement>(`/loans/${loanId}/statement`) });
  const settings = usePublicSettings();
  return (
    <QueryState query={query}>
      {(s) => (
        <div className="space-y-3">
          <div className="no-print flex justify-end">
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <Printer /> Print statement
            </Button>
          </div>
          <div className="print-only mb-4">
            <p className="text-lg font-semibold">{settings.data?.company.name}</p>
            <p className="text-sm">
              Loan statement · {s.loan.loanNumber} · {s.loan.customerName} ({s.loan.customerNumber}) · printed {formatDate(businessToday())}
            </p>
          </div>
          <div className="overflow-x-auto rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Reference</TableHead>
                  <TableHead>Description</TableHead>
                  <TableHead className="text-right">Debit</TableHead>
                  <TableHead className="text-right">Credit</TableHead>
                  <TableHead className="text-right">Interest</TableHead>
                  <TableHead className="text-right">Penalty</TableHead>
                  <TableHead className="text-right">Principal balance</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className="tabular">
                {s.lines.map((l, i) => (
                  <TableRow key={i} className={l.type === 'RECEIPT_REVERSAL' ? 'text-destructive' : undefined}>
                    <TableCell>{formatDate(l.date)}</TableCell>
                    <TableCell className="font-mono text-xs">{l.reference}</TableCell>
                    <TableCell>{l.description}</TableCell>
                    <TableCell className="text-right">{l.debitCents ? formatAmount(l.debitCents) : ''}</TableCell>
                    <TableCell className="text-right">{l.creditCents ? formatAmount(l.creditCents) : ''}</TableCell>
                    <TableCell className="text-right">{l.interestCents ? formatAmount(l.interestCents) : ''}</TableCell>
                    <TableCell className="text-right">{l.penaltyCents ? formatAmount(l.penaltyCents) : ''}</TableCell>
                    <TableCell className="text-right font-medium">{formatAmount(l.principalBalanceCents)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <DetailList
            columns={4}
            className="rounded-lg border p-3"
            items={[
              { label: 'Total paid', value: formatLkr(s.summary.totalPaidCents) },
              { label: 'Principal outstanding', value: formatLkr(s.summary.principalOutstandingCents) },
              { label: 'Interest outstanding', value: formatLkr(s.summary.interestOutstandingCents) },
              { label: 'Penalty outstanding', value: formatLkr(s.summary.penaltyOutstandingCents) },
              { label: 'Total outstanding', value: <span className="font-semibold">{formatLkr(s.summary.totalOutstandingCents)}</span> },
              { label: 'Arrears', value: formatLkr(s.summary.arrearsAmountCents) },
              { label: 'Days past due', value: s.summary.dpd },
            ]}
          />
        </div>
      )}
    </QueryState>
  );
}

export function LoanDetailPage() {
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'overview';
  const settings = usePublicSettings();
  const canCollections = useCan('collections.read');
  const canReceipts = useCan('repayments.read');
  const query = useQuery({ queryKey: ['loans', id], queryFn: () => apiGet<Loan>(`/loans/${id}`) });
  return (
    <QueryState query={query}>
      {(l) => {
        const app = typeof l.applicationId === 'object' ? l.applicationId : null;
        const customer = typeof l.customerId === 'object' ? l.customerId : null;
        const repaidPct = l.totalPayableCents ? ((l.principalPaidCents + l.interestPaidCents) / l.totalPayableCents) * 100 : 0;
        const bucketLabel = settings.data?.arrearsBuckets.find((b) => b.code === l.arrearsBucket)?.label;
        return (
          <>
            <PageHeader
              breadcrumbs={[{ label: 'Loans', to: '/loans' }, { label: l.loanNumber }]}
              title={
                <span className="flex flex-wrap items-center gap-2">
                  {l.loanNumber} <StatusBadge status={l.status} /> {l.status === 'ACTIVE' && <StatusBadge status={l.arrearsBucket} label={bucketLabel} />}
                </span>
              }
              description={
                <>
                  <Link to={`/customers/${idOf(customer)}`} className="text-primary hover:underline">
                    {l.customerName} ({l.customerNumber})
                  </Link>{' '}
                  · {l.product.name} · {l.branchId.code}
                </>
              }
              actions={
                l.status === 'ACTIVE' ? (
                  <Can perform="repayments.create">
                    <RepaymentDialog loan={l} />
                  </Can>
                ) : undefined
              }
            />
            {l.dpd > 0 && (
              <Alert variant="destructive" className="no-print mb-4">
                <AlertTitle>
                  {l.dpd} days past due · {l.overdueInstallments} installment(s) overdue
                </AlertTitle>
                <AlertDescription>Arrears {formatLkr(l.arrearsAmountCents)} including penalty. Last payment {l.lastPaymentDate ? `${formatLkr(l.lastPaymentAmountCents)} on ${formatDate(l.lastPaymentDate)}` : 'none'}.</AlertDescription>
              </Alert>
            )}
            <div className="no-print mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard featured label="Total outstanding" icon={<Wallet />} value={formatLkr(l.totalOutstandingCents)} hint={`Principal ${formatLkr(l.principalOutstandingCents)}`} />
              <StatCard label="Next due" icon={<CalendarClock />} value={l.nextDueDate ? formatLkr(l.nextDueAmountCents) : '—'} hint={l.nextDueDate ? formatDate(l.nextDueDate) : l.status === 'CLOSED' ? `Closed ${formatDate(l.closedAt)}` : undefined} />
              <StatCard label="Arrears" icon={<AlertTriangle />} value={formatLkr(l.arrearsAmountCents)} tone={l.arrearsAmountCents > 0 ? 'danger' : 'default'} hint={`DPD ${l.dpd}`} />
              <StatCard label="Repaid" icon={<PieChart />} tone={repaidPct >= 100 ? 'success' : 'default'} value={formatPercent(repaidPct, 1)} footer={<Progress value={Math.min(100, repaidPct)} aria-label="Share of principal and interest repaid" />} />
            </div>
            <Tabs value={tab} onValueChange={(t) => setParams({ tab: t }, { replace: true })}>
              <TabsList className="no-print mb-3">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="schedule">Schedule</TabsTrigger>
                {canReceipts && <TabsTrigger value="receipts">Receipts</TabsTrigger>}
                <TabsTrigger value="statement">Statement</TabsTrigger>
                {canCollections && <TabsTrigger value="collections">Collections</TabsTrigger>}
                <TabsTrigger value="documents">Documents</TabsTrigger>
              </TabsList>
              <TabsContent value="overview" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Facility</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DetailList
                      items={[
                        { label: 'Principal', value: formatLkr(l.principalCents) },
                        { label: 'Rate', value: `${l.product.annualInterestRate}% p.a. ${humanize(l.product.interestMethod).toLowerCase()}` },
                        { label: 'Tenure', value: `${l.tenure} ${freqUnit(l.product.repaymentFrequency)}` },
                        { label: 'Installment', value: formatLkr(l.installmentCents) },
                        { label: 'Total interest', value: formatLkr(l.totalInterestCents) },
                        { label: 'Total payable', value: formatLkr(l.totalPayableCents) },
                        { label: 'Fees deducted', value: formatLkr(l.processingFeeCents + l.documentationFeeCents) },
                        { label: 'Net disbursed', value: formatLkr(l.netDisbursedCents) },
                        { label: 'Disbursed', value: formatDate(l.disbursementDate) },
                        { label: 'Maturity', value: formatDate(l.maturityDate) },
                        { label: 'Penalty', value: `${l.product.penaltyRatePerMonth}% per month after ${l.product.graceDays} grace days` },
                        { label: 'Application', value: app ? <Link to={`/loans/applications/${app._id}`} className="text-primary hover:underline">{app.applicationNumber}</Link> : '—' },
                        app ? { label: 'Purpose', value: app.purpose, full: true } : null,
                      ]}
                    />
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Position</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DetailList
                      items={[
                        { label: 'Principal paid', value: formatLkr(l.principalPaidCents) },
                        { label: 'Interest paid', value: formatLkr(l.interestPaidCents) },
                        { label: 'Penalty charged', value: formatLkr(l.penaltyChargedCents) },
                        { label: 'Penalty paid', value: formatLkr(l.penaltyPaidCents) },
                        { label: 'Principal O/S', value: formatLkr(l.principalOutstandingCents) },
                        { label: 'Interest O/S', value: formatLkr(l.interestOutstandingCents) },
                        { label: 'Penalty O/S', value: formatLkr(l.penaltyOutstandingCents) },
                        { label: 'Total O/S', value: <span className="font-semibold">{formatLkr(l.totalOutstandingCents)}</span> },
                        { label: 'Loan officer', value: refName(l.loanOfficerId) },
                        { label: 'Collection officer', value: refName(l.collectionOfficerId) },
                        { label: 'Customer mobile', value: customer?.mobile ? <a href={`tel:${customer.mobile}`} className="text-primary hover:underline">{customer.mobile}</a> : '—' },
                        { label: 'Disbursement', value: l.disbursement ? `${l.disbursement.disbursementNumber} · ${humanize(l.disbursement.paymentMethod)}${l.disbursement.journalEntryId ? ` · ${l.disbursement.journalEntryId.jvNumber}` : ''}` : '—', full: true },
                      ]}
                    />
                  </CardContent>
                </Card>
                {app && (app.guarantors.length > 0 || app.collateral.length > 0) && (
                  <Card className="lg:col-span-2">
                    <CardHeader>
                      <CardTitle className="text-base">Security</CardTitle>
                    </CardHeader>
                    <CardContent className="grid grid-cols-1 gap-4 text-sm md:grid-cols-2">
                      <div>
                        <p className="mb-1 font-medium">Guarantors</p>
                        {app.guarantors.length ? app.guarantors.map((g) => <p key={g.customerId}><Link to={`/customers/${g.customerId}`} className="text-primary hover:underline">{g.name}</Link> <span className="text-muted-foreground">{g.relationship}</span></p>) : <p className="text-muted-foreground">None</p>}
                      </div>
                      <div>
                        <p className="mb-1 font-medium">Collateral</p>
                        {app.collateral.length ? app.collateral.map((c, i) => <p key={i}>{humanize(c.type)}: {c.description} {c.valueCents ? <span className="text-muted-foreground">({formatLkr(c.valueCents)})</span> : null}</p>) : <p className="text-muted-foreground">None</p>}
                      </div>
                    </CardContent>
                  </Card>
                )}
              </TabsContent>
              <TabsContent value="schedule">
                <InstallmentsTab loanId={l._id} />
              </TabsContent>
              {canReceipts && (
                <TabsContent value="receipts">
                  <ReceiptsTab loanId={l._id} />
                </TabsContent>
              )}
              <TabsContent value="statement">
                <StatementTab loanId={l._id} />
              </TabsContent>
              {canCollections && (
                <TabsContent value="collections">
                  <LoanCollectionsPanel loanId={l._id} loanNumber={l.loanNumber} />
                </TabsContent>
              )}
              <TabsContent value="documents">
                <Card>
                  <CardContent>
                    <DocumentsPanel entityType="LOAN" entityId={l._id} />
                  </CardContent>
                </Card>
              </TabsContent>
            </Tabs>
          </>
        );
      }}
    </QueryState>
  );
}

// ── Disbursements register ───────────────────────────────────────────────

interface DisbursementRow {
  _id: string;
  disbursementNumber: string;
  date: string;
  loanId: { _id: string; loanNumber: string; customerName: string; product?: { name: string } } | string;
  branchId: { code: string };
  principalCents: number;
  processingFeeCents: number;
  documentationFeeCents: number;
  netAmountCents: number;
  paymentMethod: string;
  reference: string;
  createdBy?: { fullName: string };
}

export function DisbursementsPage() {
  const { values, set } = useListParams();
  const query = useQuery({ queryKey: ['disbursements', values], queryFn: () => apiList<DisbursementRow>('/disbursements', values) });
  const loanOf = (r: DisbursementRow) => (typeof r.loanId === 'object' ? r.loanId : null);
  const columns: Column<DisbursementRow>[] = [
    { key: 'no', header: 'Voucher', cell: (r) => <span className="font-medium">{r.disbursementNumber}</span> },
    { key: 'date', header: 'Date', cell: (r) => formatDate(r.date) },
    { key: 'loan', header: 'Loan', cell: (r) => loanOf(r)?.loanNumber },
    { key: 'customer', header: 'Customer', cell: (r) => loanOf(r)?.customerName, hideOnMobile: true },
    { key: 'principal', header: 'Principal', align: 'right', cell: (r) => formatLkr(r.principalCents) },
    { key: 'fees', header: 'Fees', align: 'right', cell: (r) => formatAmount(r.processingFeeCents + r.documentationFeeCents), hideOnMobile: true },
    { key: 'net', header: 'Net paid', align: 'right', cell: (r) => formatLkr(r.netAmountCents) },
    { key: 'method', header: 'Method', cell: (r) => humanize(r.paymentMethod), hideOnMobile: true },
    { key: 'branch', header: 'Branch', cell: (r) => r.branchId?.code, hideOnMobile: true },
    { key: 'by', header: 'By', cell: (r) => r.createdBy?.fullName, hideOnMobile: true },
  ];
  return (
    <>
      <PageHeader title="Disbursements" description="Loan payouts. Disburse approved applications from the approval inbox." />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Voucher number">
        <Input type="date" aria-label="From" className="sm:w-40" value={values.from ?? ''} onChange={(e) => set({ from: e.target.value })} />
        <Input type="date" aria-label="To" className="sm:w-40" value={values.to ?? ''} onChange={(e) => set({ to: e.target.value })} />
        <BranchFilter value={values.branchId} onChange={(branchId) => set({ branchId })} />
      </TableToolbar>
      <DataTable
        columns={columns}
        rows={query.data?.items}
        rowKey={(r) => r._id}
        loading={query.isPending}
        error={query.error}
        onRetry={() => void query.refetch()}
        meta={query.data?.meta}
        onPageChange={(page) => set({ page }, false)}
        rowHref={(r) => `/loans/${idOf(r.loanId)}`}
      />
    </>
  );
}
