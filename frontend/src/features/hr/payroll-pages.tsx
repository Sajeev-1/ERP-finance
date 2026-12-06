import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Banknote, Building2, Calculator, CheckCircle2, Download, FileSpreadsheet, Landmark, Loader2, Plus, Printer, ReceiptText, Send, Trash2, Wallet, XCircle } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Textarea } from '@/components/ui/textarea';
import { BranchFilter } from '@/components/common/branch-filter';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { PersonCell } from '@/components/common/initials-avatar';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { StatCard } from '@/components/common/stat-card';
import { EmptyState, QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useAuth, useCan, useCanAny } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiList, apiPost, apiPut, downloadFile } from '@/lib/api/http';
import { businessToday, formatAmount, formatDate, formatDateTime, formatLkr, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAccounts } from '@/features/accounting/api';
import { useAccessibleBranches } from '@/features/shared/api';
import { branchCode, MONTHS, monthName, PAYROLL_STATUSES, type Payslip, type PayrollRun } from './api';

const employerCost = (t: PayrollRun['totals']) => t.grossCents + t.epfEmployerCents + t.etfCents;

// ── Run list ─────────────────────────────────────────────────────────────

export function PayrollPage() {
  const { values, set } = useListParams();
  const query = useQuery({ queryKey: ['hr', 'payroll', 'list', values], queryFn: () => apiList<PayrollRun>('/hr/payroll', values) });
  const latest = query.data?.items.find((r) => r.status === 'POSTED' || r.status === 'PAID');
  const waiting = query.data?.items.filter((r) => r.status === 'PENDING_APPROVAL').length ?? 0;
  const thisYear = Number(businessToday().slice(0, 4));
  const columns: Column<PayrollRun>[] = [
    { key: 'period', header: 'Month', sortKey: 'year', cell: (r) => <span className="font-medium">{monthName(r.year, r.month)}</span> },
    { key: 'no', header: 'Run', cell: (r) => <span className="text-muted-foreground">{r.runNumber}</span>, hideOnMobile: true },
    { key: 'branch', header: 'Branch', cell: (r) => branchCode(r.branchId), hideOnMobile: true },
    { key: 'emp', header: 'Staff', align: 'right', cell: (r) => r.totals.employees, hideOnMobile: true },
    { key: 'gross', header: 'Gross (LKR)', align: 'right', cell: (r) => formatAmount(r.totals.grossCents), hideOnMobile: true },
    { key: 'net', header: 'Net pay (LKR)', align: 'right', cell: (r) => <span className="font-semibold">{formatAmount(r.totals.netCents)}</span> },
    { key: 'warn', header: <span className="sr-only">Warnings</span>, cell: (r) => (r.totals.warnings && (r.status === 'DRAFT' || r.status === 'PENDING_APPROVAL') ? <AlertTriangle className="size-4 text-amber-500" aria-label={`${r.totals.warnings} warnings`} /> : null), hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <>
      <PageHeader eyebrow="HR & Payroll" title="Payroll" description="Monthly salary runs with EPF, ETF and APIT, approved by a second person and posted to the ledger" actions={<Can perform="payroll.process"><NewRunDialog /></Can>} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard featured label={latest ? `Net pay · ${monthName(latest.year, latest.month)}` : 'Net pay · last posted run'} icon={<Wallet />} value={latest ? formatLkr(latest.totals.netCents) : '—'} hint={latest ? `${latest.totals.employees} employees · ${branchCode(latest.branchId)}` : 'No posted payroll yet'} />
        <StatCard label="Employer cost" icon={<Building2 />} value={latest ? formatLkr(employerCost(latest.totals)) : '—'} hint="Gross + EPF 12% + ETF 3%" />
        <StatCard label="Awaiting approval" icon={<Send />} tone={waiting ? 'warning' : 'default'} value={waiting} hint="Runs submitted for posting" />
      </div>
      <TableToolbar>
        <NativeSelect className="sm:w-32" aria-label="Year" value={values.year ?? ''} placeholder="All years" onChange={(e) => set({ year: e.target.value })} options={[thisYear, thisYear - 1, thisYear - 2].map((y) => ({ value: String(y), label: String(y) }))} />
        <NativeSelect className="sm:w-44" aria-label="Status" value={values.status ?? ''} placeholder="Any status" onChange={(e) => set({ status: e.target.value })} options={toOptions(PAYROLL_STATUSES, humanize)} />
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
        onPageChange={(p) => set({ page: p }, false)}
        sort={values.sort}
        onSortChange={(sort) => set({ sort })}
        rowHref={(r) => `/hr/payroll/${r._id}`}
        empty={<EmptyState icon={<Banknote />} title="No payroll runs" description="Start a run for last month once attendance and leave are complete." />}
      />
    </>
  );
}

function NewRunDialog() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { user } = useAuth();
  const branches = useAccessibleBranches();
  const today = businessToday();
  const [open, setOpen] = useState(false);
  const defaults = () => {
    const y = Number(today.slice(0, 4));
    const m = Number(today.slice(5, 7));
    // Default to last month: the current month is usually still in progress.
    return { year: m === 1 ? y - 1 : y, month: m === 1 ? 12 : m - 1, branchId: '', notes: '' };
  };
  const [f, setF] = useState(defaults);
  const create = useMutation({
    mutationFn: () => apiPost<PayrollRun>('/hr/payroll', { year: f.year, month: f.month, ...(f.branchId ? { branchId: f.branchId } : {}), ...(f.notes.trim() ? { notes: f.notes.trim() } : {}) }),
    onSuccess: (r) => {
      toast.success(`${r.runNumber} calculated for ${r.totals.employees} employees`);
      void qc.invalidateQueries({ queryKey: ['hr', 'payroll'] });
      navigate(`/hr/payroll/${r._id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const multiBranch = !!user && (user.allBranches || user.branches.length > 1);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setF(defaults());
          create.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Plus /> New payroll run
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New payroll run</DialogTitle>
          <DialogDescription>Payslips are calculated from each employee&apos;s pay structure, attendance and approved leave. You can adjust and recalculate until the run is submitted.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Month">
            <NativeSelect value={String(f.month)} onChange={(e) => setF({ ...f, month: Number(e.target.value) })} options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} />
          </Field>
          <Field label="Year">
            <Input type="number" min={2000} max={2100} value={f.year} onChange={(e) => setF({ ...f, year: Number(e.target.value) })} />
          </Field>
          {multiBranch ? (
            <Field label="Branch" className="col-span-2">
              <NativeSelect value={f.branchId} placeholder="My branch" onChange={(e) => setF({ ...f, branchId: e.target.value })} options={(branches.data ?? []).map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` }))} />
            </Field>
          ) : null}
          <Field label="Notes" className="col-span-2">
            <Textarea rows={2} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
          </Field>
        </div>
        <DialogFooter>
          <Button disabled={create.isPending || f.year < 2000} onClick={() => create.mutate()}>
            {create.isPending ? <Loader2 className="animate-spin" /> : <Calculator />} Calculate payroll
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Run detail ───────────────────────────────────────────────────────────

export function PayrollRunPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const canProcess = useCan('payroll.process');
  const canApprove = useCan('payroll.approve');
  const canBankList = useCanAny('payroll.approve', 'employees.viewSensitive');
  const [slipId, setSlipId] = useState<string | null>(null);
  const query = useQuery({ queryKey: ['hr', 'payroll', id], queryFn: () => apiGet<PayrollRun>(`/hr/payroll/${id}`) });
  const run = query.data;
  const slip = run?.payslips?.find((s) => s._id === slipId) ?? null;

  const act = async (path: string, body: object, done: string) => {
    try {
      const r = await apiPost<PayrollRun>(`/hr/payroll/${id}/${path}`, body);
      toast.success(done);
      qc.setQueryData(['hr', 'payroll', id], r);
      void qc.invalidateQueries({ queryKey: ['hr', 'payroll', 'list'] });
      return r;
    } catch (e) {
      toast.error(errorMessage(e));
      throw e;
    }
  };
  const download = async (kind: 'register' | 'bank-transfer') => {
    try {
      await downloadFile(`/hr/payroll/${id}/${kind}.csv`, undefined, `${run?.runNumber}-${kind}.csv`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const columns: Column<Payslip>[] = [
    { key: 'emp', header: 'Employee', cell: (s) => <PersonCell name={s.employee.fullName} sub={`${s.employee.employeeNumber} · ${s.employee.designation}`} /> },
    { key: 'days', header: 'Days paid', align: 'right', cell: (s) => <span className={cn(s.payableDays < s.daysInMonth && 'text-amber-700 dark:text-amber-300')}>{s.payableDays}/{s.daysInMonth}</span>, hideOnMobile: true },
    { key: 'ot', header: 'Overtime', align: 'right', cell: (s) => (s.overtimeCents ? formatAmount(s.overtimeCents) : '—'), hideOnMobile: true },
    { key: 'nopay', header: 'No-pay', align: 'right', cell: (s) => (s.noPayCents ? <span className="text-destructive">−{formatAmount(s.noPayCents)}</span> : '—'), hideOnMobile: true },
    { key: 'gross', header: 'Gross', align: 'right', cell: (s) => formatAmount(s.grossCents) },
    { key: 'epf', header: 'EPF 8%', align: 'right', cell: (s) => formatAmount(s.epfEmployeeCents), hideOnMobile: true },
    { key: 'apit', header: 'APIT', align: 'right', cell: (s) => (s.apitCents ? formatAmount(s.apitCents) : '—'), hideOnMobile: true },
    { key: 'ded', header: 'Other ded.', align: 'right', cell: (s) => (s.staffLoanCents + s.otherDeductionsCents ? formatAmount(s.staffLoanCents + s.otherDeductionsCents) : '—'), hideOnMobile: true },
    { key: 'net', header: 'Net pay', align: 'right', cell: (s) => <span className={cn('font-semibold', s.netCents < 0 && 'text-destructive')}>{formatAmount(s.netCents)}</span> },
    { key: 'flags', header: <span className="sr-only">Flags</span>, cell: (s) => (s.warnings.length ? <AlertTriangle className="size-4 text-amber-500" aria-label={s.warnings.join('; ')} /> : s.adjustments.length ? <span className="text-xs text-primary">adj.</span> : null), hideOnMobile: true },
  ];

  return (
    <QueryState query={query}>
      {(r) => {
        const t = r.totals;
        const maker = [r.createdBy?._id, r.submittedBy?._id].includes(user?.id);
        const warnings = (r.payslips ?? []).flatMap((s) => s.warnings.map((w) => `${s.employee.fullName}: ${w}`));
        return (
          <>
            <PageHeader
              breadcrumbs={[{ label: 'Payroll', to: '/hr/payroll' }, { label: r.runNumber }]}
              title={
                <span className="flex flex-wrap items-center gap-3">
                  {monthName(r.year, r.month)} payroll <StatusBadge status={r.status} />
                </span>
              }
              description={`${r.runNumber} · ${branchCode(r.branchId)} · ${t.employees} employees${r.calculatedAt ? ` · calculated ${formatDateTime(r.calculatedAt)}` : ''}`}
              actions={
                <>
                  <Button variant="outline" onClick={() => void download('register')}>
                    <FileSpreadsheet /> Register
                  </Button>
                  {canBankList && (r.status === 'POSTED' || r.status === 'PAID' || r.status === 'PENDING_APPROVAL') ? (
                    <Button variant="outline" onClick={() => void download('bank-transfer')}>
                      <Download /> Bank list
                    </Button>
                  ) : null}
                  {r.status === 'DRAFT' && canProcess ? (
                    <>
                      <Button variant="outline" onClick={() => void act('calculate', {}, 'Payroll recalculated').catch(() => undefined)}>
                        <Calculator /> Recalculate
                      </Button>
                      <ConfirmDialog
                        title="Submit for approval?"
                        description="Payslips are recalculated from the latest attendance and leave, then frozen until an approver posts or returns the run."
                        confirmLabel="Submit"
                        onConfirm={() => act('submit', {}, 'Submitted for approval')}
                        trigger={
                          <Button>
                            <Send /> Submit
                          </Button>
                        }
                      />
                    </>
                  ) : null}
                  {r.status === 'PENDING_APPROVAL' && canApprove ? (
                    maker ? (
                      <Button disabled title="Someone other than the preparer must approve">
                        <CheckCircle2 /> Approve & post
                      </Button>
                    ) : (
                      <>
                        <ConfirmDialog
                          title="Return to the preparer?"
                          reason="required"
                          destructive
                          confirmLabel="Return run"
                          onConfirm={(reason) => act('reject', { reason }, 'Returned to the preparer')}
                          trigger={
                            <Button variant="outline">
                              <XCircle /> Return
                            </Button>
                          }
                        />
                        <ConfirmDialog
                          title={`Approve and post ${monthName(r.year, r.month)} payroll?`}
                          description={
                            <>
                              A journal of {formatLkr(employerCost(t))} is posted (salaries, EPF 12% and ETF expense against EPF, ETF, APIT and salaries payable). Attendance and leave for the month are then locked, and employees can see their payslips.
                            </>
                          }
                          confirmLabel="Approve & post"
                          onConfirm={() => act('approve', {}, 'Payroll posted to the ledger')}
                          trigger={
                            <Button>
                              <CheckCircle2 /> Approve & post
                            </Button>
                          }
                        />
                      </>
                    )
                  ) : null}
                  {r.status === 'POSTED' && canApprove ? <PayDialog run={r} onPaid={(p) => qc.setQueryData(['hr', 'payroll', id], p)} /> : null}
                  {(r.status === 'DRAFT' || r.status === 'PENDING_APPROVAL') && canProcess ? (
                    <ConfirmDialog
                      title="Cancel this payroll run?"
                      description="The run and its payslips are discarded. You can start a new run for the month afterwards."
                      destructive
                      confirmLabel="Cancel run"
                      onConfirm={() => act('cancel', {}, 'Payroll run cancelled').then(() => navigate('/hr/payroll'))}
                      trigger={
                        <Button variant="ghost" className="text-destructive">
                          <Trash2 /> Cancel run
                        </Button>
                      }
                    />
                  ) : null}
                </>
              }
            />
            {r.status === 'DRAFT' && r.rejectionReason ? (
              <Alert variant="destructive" className="mb-4">
                <XCircle />
                <AlertTitle>Returned by the approver</AlertTitle>
                <AlertDescription>{r.rejectionReason}</AlertDescription>
              </Alert>
            ) : null}
            {warnings.length && (r.status === 'DRAFT' || r.status === 'PENDING_APPROVAL') ? (
              <Alert className="mb-4 border-amber-500/30 bg-amber-50/60 dark:bg-amber-400/5">
                <AlertTriangle className="text-amber-600" />
                <AlertTitle>
                  {warnings.length} item{warnings.length === 1 ? '' : 's'} to check
                </AlertTitle>
                <AlertDescription>
                  <ul className="list-disc pl-4">
                    {warnings.slice(0, 6).map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                    {warnings.length > 6 ? <li>…and {warnings.length - 6} more</li> : null}
                  </ul>
                </AlertDescription>
              </Alert>
            ) : null}
            <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <StatCard featured label="Net pay" icon={<Wallet />} value={formatLkr(t.netCents)} hint={`Gross ${formatLkr(t.grossCents)}`} />
              <StatCard label="EPF (8% + 12%)" icon={<Landmark />} value={formatLkr(t.epfEmployeeCents + t.epfEmployerCents)} hint={`Employee ${formatAmount(t.epfEmployeeCents)} · employer ${formatAmount(t.epfEmployerCents)}`} />
              <StatCard label="ETF 3% · APIT" icon={<ReceiptText />} value={formatLkr(t.etfCents + t.apitCents)} hint={`ETF ${formatAmount(t.etfCents)} · APIT ${formatAmount(t.apitCents)}`} />
              <StatCard label="Employer cost" icon={<Building2 />} value={formatLkr(employerCost(t))} hint={t.staffLoanCents ? `Staff loans recovered ${formatAmount(t.staffLoanCents)}` : 'Gross + EPF 12% + ETF'} />
            </div>
            <Card className="mb-4 py-0">
              <CardContent className="px-5 py-4">
                <ol className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4" aria-label="Approval trail">
                  <Step index={1} done label="Prepared" who={r.createdBy?.fullName} when={r.createdAt} />
                  <Step index={2} done={!!r.submittedAt} label="Submitted" who={r.submittedBy?.fullName} when={r.submittedAt} />
                  <Step index={3} done={!!r.postedAt} label="Approved & posted" who={r.approvedBy?.fullName} when={r.postedAt} extra={r.journalEntryId ? <Link className="text-primary hover:underline" to={`/accounting/journals/${r.journalEntryId._id}`}>{r.journalEntryId.jvNumber}</Link> : null} />
                  <Step index={4} done={!!r.paidOn} label="Paid" who={r.paidBy?.fullName} when={r.paidOn} dateOnly extra={r.paymentJournalEntryId ? <Link className="text-primary hover:underline" to={`/accounting/journals/${r.paymentJournalEntryId._id}`}>{r.paymentJournalEntryId.jvNumber}</Link> : null} last />
                </ol>
                {r.notes ? <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">{r.notes}</p> : null}
              </CardContent>
            </Card>
            <Card className="min-w-0 py-0">
              <CardContent className="p-0">
                <DataTable
                  dense
                  columns={columns}
                  rows={r.payslips}
                  rowKey={(s) => s._id}
                  onRowClick={(s) => setSlipId(s._id)}
                  empty={<EmptyState title="No employees on the payroll" description="Nobody was employed on this branch during the month." />}
                />
              </CardContent>
            </Card>
            <p className="mt-2 text-xs text-muted-foreground">Select an employee to see the full payslip{r.status === 'DRAFT' && canProcess ? ' and add one-off earnings or deductions' : ''}.</p>
            <PayslipDialog slip={slip} run={r} editable={r.status === 'DRAFT' && canProcess} onClose={() => setSlipId(null)} onSaved={(next) => qc.setQueryData(['hr', 'payroll', id], next)} />
          </>
        );
      }}
    </QueryState>
  );
}

/** One step of the horizontal approval trail: marker and connector on top, details below. */
function Step({ index, done, label, who, when, extra, dateOnly, last }: { index: number; done: boolean; label: string; who?: string; when?: string | null; extra?: ReactNode; dateOnly?: boolean; last?: boolean }) {
  return (
    <li className="min-w-0">
      <div className="mb-2 flex items-center gap-2">
        <span className={cn('flex size-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold', done ? 'bg-emerald-500 text-white' : 'bg-muted text-muted-foreground')}>{done ? <CheckCircle2 className="size-4" /> : index}</span>
        {!last ? <span aria-hidden className={cn('hidden h-px flex-1 md:block', done ? 'bg-emerald-500/40' : 'bg-border')} /> : null}
      </div>
      <p className={cn('font-medium', !done && 'text-muted-foreground')}>{label}</p>
      {done ? (
        <p className="text-xs text-muted-foreground">
          {who ?? '—'}
          {when ? ` · ${dateOnly ? formatDate(when) : formatDateTime(when)}` : ''}
          {extra ? <> · {extra}</> : null}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Pending</p>
      )}
    </li>
  );
}

function PayDialog({ run, onPaid }: { run: PayrollRun; onPaid: (r: PayrollRun) => void }) {
  const qc = useQueryClient();
  const accounts = useAccounts();
  const [open, setOpen] = useState(false);
  const [accountCode, setAccountCode] = useState('');
  const [paidOn, setPaidOn] = useState(businessToday());
  const options = (accounts.data ?? []).filter((a) => a.isCashOrBank && !a.isGroup && a.isActive);
  const pay = useMutation({
    mutationFn: () => apiPost<PayrollRun>(`/hr/payroll/${run._id}/pay`, { accountCode, paidOn }),
    onSuccess: (r) => {
      toast.success('Salaries marked as paid');
      onPaid(r);
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ['hr', 'payroll', 'list'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setAccountCode(options.find((a) => a.name.toLowerCase().includes('bank'))?.code ?? options[0]?.code ?? '');
          setPaidOn(businessToday());
          pay.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <Banknote /> Record payment
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Record salary payment</DialogTitle>
          <DialogDescription>Posts Dr Salaries Payable / Cr the account below for {formatLkr(run.totals.netCents)}. Download the bank list to upload to your bank first.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="Paid from" required>
            <NativeSelect value={accountCode} onChange={(e) => setAccountCode(e.target.value)} placeholder="Choose a cash or bank account" options={options.map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }))} />
          </Field>
          <Field label="Payment date" required>
            <Input type="date" value={paidOn} max={businessToday()} onChange={(e) => setPaidOn(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button disabled={!accountCode || !paidOn || pay.isPending} onClick={() => pay.mutate()}>
            {pay.isPending && <Loader2 className="animate-spin" />} Post payment
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Payslip dialog with adjustments ──────────────────────────────────────

type Adj = Payslip['adjustments'][number];

function PayslipDialog({ slip, run, editable, onClose, onSaved }: { slip: Payslip | null; run: PayrollRun; editable: boolean; onClose: () => void; onSaved: (r: PayrollRun) => void }) {
  const [rows, setRows] = useState<Adj[]>([]);
  const [forId, setForId] = useState<string | null>(null);
  if (slip && slip._id !== forId) {
    setForId(slip._id);
    setRows(slip.adjustments.map((a) => ({ ...a })));
  }
  const save = useMutation({
    mutationFn: () => apiPut<PayrollRun>(`/hr/payroll/${run._id}/payslips/${slip!._id}/adjustments`, { adjustments: rows.map((a) => ({ label: a.label.trim(), amountCents: a.amountCents, type: a.type, epfLiable: a.type === 'EARNING' && a.epfLiable })) }),
    onSuccess: (r) => {
      toast.success('Adjustments saved and payslip recalculated');
      onSaved(r);
      setForId(null);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const invalid = rows.some((a) => a.label.trim().length < 2 || !a.amountCents || a.amountCents <= 0);
  const changed = slip ? JSON.stringify(rows.map(({ label, amountCents, type, epfLiable }) => ({ label, amountCents, type, epfLiable }))) !== JSON.stringify(slip.adjustments.map(({ label, amountCents, type, epfLiable }) => ({ label, amountCents, type, epfLiable }))) : false;
  return (
    <Dialog open={!!slip} onOpenChange={(o) => !o && (setForId(null), onClose())}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        {slip ? (
          <>
            <DialogHeader>
              <DialogTitle>{slip.employee.fullName}</DialogTitle>
              <DialogDescription>
                {slip.employee.employeeNumber} · {slip.employee.designation} · {monthName(slip.year, slip.month)}
              </DialogDescription>
            </DialogHeader>
            <PayslipBreakdown slip={slip} />
            {editable ? (
              <div className="space-y-2 rounded-xl border p-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">One-off adjustments</p>
                  <Button size="sm" variant="outline" onClick={() => setRows([...rows, { label: '', amountCents: 0, type: 'EARNING', epfLiable: false }])}>
                    <Plus /> Add
                  </Button>
                </div>
                {rows.length === 0 ? <p className="text-sm text-muted-foreground">Bonuses, arrears, advances or other one-off items for this month only.</p> : null}
                {rows.map((a, i) => (
                  <div key={i} className="flex flex-wrap items-center gap-2">
                    <NativeSelect aria-label={`Adjustment ${i + 1} type`} className="w-32" value={a.type} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, type: e.target.value as Adj['type'] } : x)))} options={[{ value: 'EARNING', label: 'Earning' }, { value: 'DEDUCTION', label: 'Deduction' }]} />
                    <Input aria-label={`Adjustment ${i + 1} label`} placeholder="e.g. Festival bonus" className="min-w-36 flex-1" value={a.label} maxLength={60} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                    <div className="w-36">
                      <MoneyInput aria-label={`Adjustment ${i + 1} amount`} value={a.amountCents || null} onChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, amountCents: v ?? 0 } : x)))} />
                    </div>
                    {a.type === 'EARNING' ? (
                      <Label className="flex items-center gap-1.5 text-xs font-normal">
                        <Checkbox checked={a.epfLiable} onCheckedChange={(v) => setRows(rows.map((x, j) => (j === i ? { ...x, epfLiable: v === true } : x)))} /> EPF
                      </Label>
                    ) : null}
                    <Button size="icon-sm" variant="ghost" aria-label={`Remove adjustment ${i + 1}`} onClick={() => setRows(rows.filter((_, j) => j !== i))}>
                      <Trash2 />
                    </Button>
                  </div>
                ))}
              </div>
            ) : null}
            <DialogFooter className="gap-2 sm:justify-between">
              {slip.status === 'POSTED' || slip.status === 'PAID' ? (
                <Button asChild variant="outline">
                  <Link to={`/hr/payslips/${slip._id}`}>
                    <Printer /> Printable payslip
                  </Link>
                </Button>
              ) : (
                <span />
              )}
              {editable ? (
                <Button disabled={!changed || invalid || save.isPending} onClick={() => save.mutate()}>
                  {save.isPending && <Loader2 className="animate-spin" />} Save & recalculate
                </Button>
              ) : null}
            </DialogFooter>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

/** Earnings and deductions side by side; shared by the run dialog and the printable payslip. */
export function PayslipBreakdown({ slip }: { slip: Payslip }) {
  const earnings: Array<[string, number]> = [
    [`Basic salary${slip.payableDays < slip.daysInMonth ? ` (${slip.payableDays}/${slip.daysInMonth} days)` : ''}`, slip.basicCents],
    ...slip.allowances.map((a) => [a.name, a.amountCents] as [string, number]),
    ...(slip.overtimeCents ? [[`Overtime (${slip.overtimeHours} h)`, slip.overtimeCents] as [string, number]] : []),
    ...slip.adjustments.filter((a) => a.type === 'EARNING').map((a) => [a.label, a.amountCents] as [string, number]),
    ...(slip.noPayCents ? [[`No-pay (${slip.noPayDays} day${slip.noPayDays === 1 ? '' : 's'})`, -slip.noPayCents] as [string, number]] : []),
  ];
  const deductions: Array<[string, number]> = [
    ...(slip.epfEligible ? [['EPF employee 8%', slip.epfEmployeeCents] as [string, number]] : []),
    ...(slip.apitCents ? [['APIT', slip.apitCents] as [string, number]] : []),
    ...slip.deductions.map((d) => [d.name, d.amountCents] as [string, number]),
    ...slip.adjustments.filter((a) => a.type === 'DEDUCTION').map((a) => [a.label, a.amountCents] as [string, number]),
  ];
  const totalDeductions = deductions.reduce((t, [, v]) => t + v, 0);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Lines title="Earnings" rows={earnings} total={['Gross pay', slip.grossCents]} />
        <Lines title="Deductions" rows={deductions} total={['Total deductions', totalDeductions]} />
      </div>
      <div className="flex items-center justify-between rounded-xl bg-hero px-4 py-3 text-white print:border print:bg-none print:text-foreground">
        <span className="text-sm font-medium text-white/80 print:text-foreground">Net pay</span>
        <span className="tabular font-display text-xl font-semibold">{formatLkr(slip.netCents)}</span>
      </div>
      {slip.epfEligible ? (
        <p className="text-xs text-muted-foreground">
          Employer contributions (not deducted from pay): EPF 12% {formatLkr(slip.epfEmployerCents)} · ETF 3% {formatLkr(slip.etfCents)} · on EPF-liable earnings of {formatLkr(slip.epfLiableCents)}.
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">Not covered by EPF/ETF.</p>
      )}
    </div>
  );
}

function Lines({ title, rows, total }: { title: string; rows: Array<[string, number]>; total: [string, number] }) {
  return (
    <div>
      <p className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{title}</p>
      <div className="space-y-1 text-sm">
        {rows.length === 0 ? <p className="text-muted-foreground">None</p> : null}
        {rows.map(([label, v], i) => (
          <div key={`${label}-${i}`} className="flex justify-between gap-3">
            <span className="text-muted-foreground">{label}</span>
            <span className={cn('tabular', v < 0 && 'text-destructive')}>{v < 0 ? `−${formatAmount(-v)}` : formatAmount(v)}</span>
          </div>
        ))}
        <Separator className="my-1.5" />
        <div className="flex justify-between gap-3 font-semibold">
          <span>{total[0]}</span>
          <span className="tabular">{formatAmount(total[1])}</span>
        </div>
      </div>
    </div>
  );
}

// ── Printable payslip (HR view and self-service) ────────────────────────

export function PayslipPage({ self }: { self?: boolean }) {
  const { id = '' } = useParams();
  const query = useQuery({ queryKey: self ? ['me', 'hr', 'payslip', id] : ['hr', 'payslip', id], queryFn: () => apiGet<Payslip>(self ? `/me/hr/payslips/${id}` : `/hr/payroll/payslips/${id}`) });
  return (
    <QueryState query={query}>
      {(s) => (
        <>
          <div className="no-print">
            <PageHeader
              breadcrumbs={self ? [{ label: 'My HR', to: '/me/hr' }, { label: `Payslip ${monthName(s.year, s.month)}` }] : [{ label: 'Payroll', to: '/hr/payroll' }, { label: 'Run', to: `/hr/payroll/${s.runId}` }, { label: s.employee.employeeNumber }]}
              title={`Payslip · ${monthName(s.year, s.month)}`}
              description={`${s.employee.fullName} · ${s.employee.employeeNumber}`}
              actions={
                <Button variant="outline" onClick={() => window.print()}>
                  <Printer /> Print
                </Button>
              }
            />
          </div>
          <Card className="mx-auto max-w-2xl print:border-0 print:shadow-none">
            <CardContent className="space-y-5 py-2">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-lg font-semibold">{s.company?.name ?? 'Finance ERP'}</p>
                  {s.company?.address ? <p className="text-xs text-muted-foreground">{s.company.address}</p> : null}
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold tracking-wide uppercase">Payslip</p>
                  <p className="text-sm text-muted-foreground">{monthName(s.year, s.month)}</p>
                </div>
              </div>
              <Separator />
              <dl className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-3">
                <Meta label="Employee" value={s.employee.fullName} />
                <Meta label="Employee no." value={s.employee.employeeNumber} />
                <Meta label="Designation" value={s.employee.designation} />
                <Meta label="Department" value={s.employee.department || '—'} />
                <Meta label="EPF no." value={s.employee.epfNumber || '—'} />
                <Meta label="Paid into" value={s.employee.accountNumber ? `${s.employee.bankName} ${s.employee.accountNumber}` : 'Cash / not set'} />
              </dl>
              <Separator />
              <PayslipBreakdown slip={s} />
              <p className="pt-2 text-center text-[11px] text-muted-foreground">Computer-generated payslip · no signature required</p>
            </CardContent>
          </Card>
        </>
      )}
    </QueryState>
  );
}

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate font-medium">{value}</dd>
    </div>
  );
}

export function MyPayslipPage() {
  return <PayslipPage self />;
}

