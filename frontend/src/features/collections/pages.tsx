import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, PhoneCall, UserCheck } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { BranchFilter } from '@/components/common/branch-filter';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { EmptyState, QueryState } from '@/components/common/states';
import { StatCard } from '@/components/common/stat-card';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiList, apiPost } from '@/lib/api/http';
import { addDays, businessToday, formatDate, formatDateTime, formatLkr, formatNumber, humanize } from '@/lib/format';
import { usePublicSettings, useUserLookup } from '@/features/shared/api';
import { COLLECTION_ACTION_TYPES, COLLECTION_OUTCOMES } from '@/features/shared/constants';
import { refName } from '@/features/loans/api';
import { useResettableState } from '@/hooks/use-dialog-state';

type Ref = { _id: string; fullName: string } | null;
interface Promise_ {
  amountCents: number;
  promisedDate: string;
  status: string;
  paidCents: number;
  resolvedAt?: string | null;
}
interface WorklistRow {
  _id: string;
  loanNumber: string;
  customerName: string;
  customerNumber: string;
  customerId: { _id: string; mobile: string; phone?: string; address?: { city: string } };
  branchId: { code: string };
  product: { name: string };
  totalOutstandingCents: number;
  arrearsAmountCents: number;
  overdueInstallments: number;
  dpd: number;
  arrearsBucket: string;
  lastPaymentDate?: string | null;
  collectionOfficerId: Ref;
  lastAction: { type: string; outcome: string; actionDate: string; nextActionDate: string | null } | null;
  pendingPromise: Promise_ | null;
}
interface CollectionAction {
  _id: string;
  loanId: string;
  loanNumber: string;
  customerId: { fullName: string; customerNumber: string; mobile: string } | string;
  type: string;
  outcome: string;
  notes: string;
  actionDate: string;
  nextActionDate?: string | null;
  dpdAtAction: number;
  arrearsAtActionCents: number;
  promise?: Promise_ | null;
  createdBy: Ref;
}

// ── Log action (used on worklist rows and loan detail) ───────────────────

export function LogActionDialog({ loanId, loanNumber, trigger }: { loanId: string; loanNumber: string; trigger?: React.ReactNode }) {
  const qc = useQueryClient();
  const today = businessToday();
  const [open, setOpen] = useState(false);
  const [form, setForm, resetForm] = useResettableState(() => ({ type: 'CALL', outcome: 'CONTACTED', notes: '', nextActionDate: '', promiseAmount: null as number | null, promisedDate: addDays(today, 3) }));
  const isPromise = form.type === 'PROMISE_TO_PAY' || form.outcome === 'PROMISED';
  const save = useMutation({
    mutationFn: () =>
      apiPost(`/collections/loans/${loanId}/actions`, {
        type: form.type,
        outcome: isPromise ? 'PROMISED' : form.outcome,
        ...(form.notes ? { notes: form.notes } : {}),
        ...(form.nextActionDate ? { nextActionDate: form.nextActionDate } : {}),
        ...(isPromise ? { promise: { amountCents: form.promiseAmount, promisedDate: form.promisedDate } } : {}),
      }),
    onSuccess: () => {
      toast.success(isPromise ? 'Promise to pay recorded' : 'Action logged');
      void qc.invalidateQueries({ queryKey: ['collections'] });
      setOpen(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          resetForm(); save.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline">
            <PhoneCall /> Log action
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Collection action · {loanNumber}</DialogTitle>
          <DialogDescription>A new promise to pay replaces any earlier pending promise on this loan.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Action">
            <NativeSelect value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} options={toOptions(COLLECTION_ACTION_TYPES, humanize)} />
          </Field>
          <Field label="Outcome">
            <NativeSelect value={isPromise ? 'PROMISED' : form.outcome} disabled={form.type === 'PROMISE_TO_PAY'} onChange={(e) => setForm({ ...form, outcome: e.target.value })} options={toOptions(COLLECTION_OUTCOMES, humanize)} />
          </Field>
          {isPromise && (
            <>
              <Field label="Promised amount" required>
                <MoneyInput value={form.promiseAmount} onChange={(v) => setForm({ ...form, promiseAmount: v })} />
              </Field>
              <Field label="Promised date" required>
                <Input type="date" min={today} value={form.promisedDate} onChange={(e) => setForm({ ...form, promisedDate: e.target.value })} />
              </Field>
            </>
          )}
          <Field label="Next action date" className="col-span-2">
            <Input type="date" min={today} value={form.nextActionDate} onChange={(e) => setForm({ ...form, nextActionDate: e.target.value })} />
          </Field>
          <Field label="Notes" className="col-span-2">
            <Textarea rows={3} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
        </div>
        <DialogFooter>
          <Button disabled={save.isPending || (isPromise && (!form.promiseAmount || !form.promisedDate))} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Action history for one loan (loan detail tab). */
export function LoanCollectionsPanel({ loanId, loanNumber }: { loanId: string; loanNumber: string }) {
  const query = useQuery({ queryKey: ['collections', 'actions', loanId], queryFn: () => apiGet<CollectionAction[]>(`/collections/loans/${loanId}/actions`) });
  return (
    <div className="space-y-3">
      <Can perform="collections.act">
        <LogActionDialog loanId={loanId} loanNumber={loanNumber} />
      </Can>
      <QueryState query={query}>
        {(rows) =>
          rows.length ? (
            <Card className="divide-y py-0">
              {rows.map((a) => (
                <div key={a._id} className="flex flex-col gap-1 px-4 py-3 sm:flex-row sm:items-start sm:gap-4">
                  <div className="flex gap-2 sm:w-56">
                    <StatusBadge status={a.type} />
                    <StatusBadge status={a.outcome} />
                  </div>
                  <div className="min-w-0 flex-1 text-sm">
                    {a.promise && (
                      <p className="font-medium">
                        Promised {formatLkr(a.promise.amountCents)} by {formatDate(a.promise.promisedDate)} <StatusBadge status={a.promise.status} />
                        {a.promise.paidCents > 0 && <span className="ml-1 text-xs text-muted-foreground">paid {formatLkr(a.promise.paidCents)}</span>}
                      </p>
                    )}
                    {a.notes && <p className="whitespace-pre-line text-muted-foreground">{a.notes}</p>}
                    <p className="text-xs text-muted-foreground">
                      DPD {a.dpdAtAction} · arrears {formatLkr(a.arrearsAtActionCents)}
                      {a.nextActionDate ? ` · next action ${formatDate(a.nextActionDate)}` : ''}
                    </p>
                  </div>
                  <p className="text-xs text-muted-foreground sm:text-right">
                    {formatDateTime(a.actionDate)}
                    <br />
                    {refName(a.createdBy)}
                  </p>
                </div>
              ))}
            </Card>
          ) : (
            <EmptyState title="No collection actions" />
          )
        }
      </QueryState>
    </div>
  );
}

// ── Worklist ─────────────────────────────────────────────────────────────

interface CollectionSummary {
  buckets: Array<{ code: string; label: string; loans: number; arrearsCents: number; outstandingCents: number }>;
  promises: Record<string, { count: number; amountCents: number }>;
  actionsThisMonth: number;
  unassignedLoansInArrears: number;
}

function AssignDialog({ loanIds, onDone }: { loanIds: string[]; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [officer, setOfficer] = useState('');
  const officers = useUserLookup('collections.act');
  const save = useMutation({
    mutationFn: () => apiPost('/collections/assign', { loanIds, officerId: officer || null }),
    onSuccess: () => {
      toast.success(officer ? `${loanIds.length} loan(s) assigned` : `${loanIds.length} loan(s) unassigned`);
      setOpen(false);
      onDone();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setOfficer(''); save.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" disabled={!loanIds.length}>
          <UserCheck /> Assign {loanIds.length ? `(${loanIds.length})` : ''}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Assign collection officer</DialogTitle>
        </DialogHeader>
        <Field label="Officer">
          <NativeSelect value={officer} onChange={(e) => setOfficer(e.target.value)} placeholder="— Unassign —" options={(officers.data ?? []).map((u) => ({ value: u._id, label: u.fullName }))} />
        </Field>
        <DialogFooter>
          <Button disabled={save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function WorklistPage() {
  const qc = useQueryClient();
  const { values, set } = useListParams();
  const settings = usePublicSettings();
  const [selected, setSelected] = useState<string[]>([]);
  const query = useQuery({ queryKey: ['collections', 'worklist', values], queryFn: () => apiList<WorklistRow>('/collections/worklist', values) });
  const summary = useQuery({ queryKey: ['collections', 'summary', values.branchId], queryFn: () => apiGet<CollectionSummary>('/collections/summary', { branchId: values.branchId }) });
  const rows = query.data?.items ?? [];
  const today = businessToday();
  const toggle = (id: string, on: boolean) => setSelected((s) => (on ? [...s, id] : s.filter((x) => x !== id)));
  const columns: Column<WorklistRow>[] = [
    {
      key: 'sel',
      header: <Checkbox aria-label="Select all" checked={rows.length > 0 && selected.length === rows.length} onCheckedChange={(v) => setSelected(v === true ? rows.map((r) => r._id) : [])} />,
      cell: (r) => (
        <span onClick={(e) => e.stopPropagation()}>
          <Checkbox aria-label={`Select ${r.loanNumber}`} checked={selected.includes(r._id)} onCheckedChange={(v) => toggle(r._id, v === true)} />
        </span>
      ),
      className: 'w-8',
    },
    { key: 'loan', header: 'Loan', cell: (r) => <span className="font-medium">{r.loanNumber}</span> },
    {
      key: 'customer',
      header: 'Customer',
      cell: (r) => (
        <span>
          {r.customerName}
          <a href={`tel:${r.customerId?.mobile}`} onClick={(e) => e.stopPropagation()} className="block text-xs text-primary hover:underline">
            {r.customerId?.mobile}
          </a>
        </span>
      ),
    },
    { key: 'dpd', header: 'DPD', align: 'right', sortKey: 'dpd', cell: (r) => <span className="tabular font-semibold">{r.dpd}</span> },
    { key: 'bucket', header: 'Bucket', cell: (r) => <StatusBadge status={r.arrearsBucket} label={settings.data?.arrearsBuckets.find((b) => b.code === r.arrearsBucket)?.label} />, hideOnMobile: true },
    { key: 'arrears', header: 'Arrears', align: 'right', sortKey: 'arrearsAmountCents', cell: (r) => formatLkr(r.arrearsAmountCents) },
    { key: 'os', header: 'Outstanding', align: 'right', sortKey: 'totalOutstandingCents', cell: (r) => formatLkr(r.totalOutstandingCents), hideOnMobile: true },
    { key: 'lastpay', header: 'Last paid', sortKey: 'lastPaymentDate', cell: (r) => formatDate(r.lastPaymentDate), hideOnMobile: true },
    {
      key: 'action',
      header: 'Last action / promise',
      cell: (r) =>
        r.pendingPromise ? (
          <span className={r.pendingPromise.promisedDate.slice(0, 10) < today ? 'text-destructive' : ''}>
            PTP {formatLkr(r.pendingPromise.amountCents)} · {formatDate(r.pendingPromise.promisedDate)}
          </span>
        ) : r.lastAction ? (
          <span className="text-xs">
            {humanize(r.lastAction.type)} · {humanize(r.lastAction.outcome)}
            <span className="block text-muted-foreground">{formatDate(r.lastAction.actionDate)}</span>
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">No action yet</span>
        ),
      hideOnMobile: true,
    },
    { key: 'officer', header: 'Officer', cell: (r) => refName(r.collectionOfficerId), hideOnMobile: true },
    {
      key: 'log',
      header: '',
      cell: (r) => (
        <span onClick={(e) => e.stopPropagation()}>
          <Can perform="collections.act">
            <LogActionDialog loanId={r._id} loanNumber={r.loanNumber} trigger={<Button size="icon-sm" variant="ghost" aria-label={`Log action for ${r.loanNumber}`}><PhoneCall /></Button>} />
          </Can>
        </span>
      ),
    },
  ];
  const s = summary.data;
  return (
    <>
      <PageHeader title="Collections worklist" description="Loans in arrears, most overdue first" actions={<Can perform="collections.manage"><AssignDialog loanIds={selected} onDone={() => { setSelected([]); void qc.invalidateQueries({ queryKey: ['collections'] }); }} /></Can>} />
      {s && (
        <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <StatCard label="Loans in arrears" value={formatNumber(s.buckets.filter((b) => b.code !== 'CURRENT').reduce((t, b) => t + b.loans, 0))} hint={formatLkr(s.buckets.reduce((t, b) => t + b.arrearsCents, 0))} />
          <StatCard label="Unassigned" value={formatNumber(s.unassignedLoansInArrears)} tone={s.unassignedLoansInArrears ? 'warning' : 'default'} />
          <StatCard label="Pending promises" value={formatNumber(s.promises.PENDING?.count ?? 0)} hint={formatLkr(s.promises.PENDING?.amountCents ?? 0)} />
          <StatCard label="Actions this month" value={formatNumber(s.actionsThisMonth)} hint={`Kept ${s.promises.KEPT?.count ?? 0} · broken ${s.promises.BROKEN?.count ?? 0}`} />
        </div>
      )}
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Loan or customer">
        <NativeSelect
          className="sm:w-40"
          value={values.bucket ?? ''}
          onChange={(e) => set({ bucket: e.target.value })}
          placeholder="All buckets"
          options={(settings.data?.arrearsBuckets ?? []).filter((b) => b.code !== 'CURRENT').map((b) => ({ value: b.code, label: b.label }))}
        />
        <NativeSelect
          className="sm:w-40"
          value={values.mine === 'true' ? 'mine' : values.unassigned === 'true' ? 'unassigned' : ''}
          onChange={(e) => set({ mine: e.target.value === 'mine' ? 'true' : null, unassigned: e.target.value === 'unassigned' ? 'true' : null })}
          placeholder="All officers"
          options={[
            { value: 'mine', label: 'Assigned to me' },
            { value: 'unassigned', label: 'Unassigned' },
          ]}
        />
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
        onPageChange={(page) => {
          setSelected([]);
          set({ page }, false);
        }}
        sort={values.sort}
        onSortChange={(sort) => set({ sort })}
        rowHref={(r) => `/loans/${r._id}?tab=collections`}
        empty={<EmptyState title="No loans in arrears" description="Every loan in this view is current." />}
      />
    </>
  );
}

// ── Promises to pay ──────────────────────────────────────────────────────

export function PromisesPage() {
  const { values, set } = useListParams({ status: 'PENDING' });
  const query = useQuery({ queryKey: ['collections', 'promises', values], queryFn: () => apiList<CollectionAction>('/collections/promises', values) });
  const today = businessToday();
  const columns: Column<CollectionAction>[] = [
    { key: 'date', header: 'Promised date', cell: (r) => <span className={r.promise?.status === 'PENDING' && r.promise.promisedDate.slice(0, 10) < today ? 'font-medium text-destructive' : ''}>{formatDate(r.promise?.promisedDate)}</span> },
    { key: 'loan', header: 'Loan', cell: (r) => <span className="font-medium">{r.loanNumber}</span> },
    { key: 'customer', header: 'Customer', cell: (r) => (typeof r.customerId === 'object' ? r.customerId.fullName : '') },
    { key: 'mobile', header: 'Mobile', cell: (r) => (typeof r.customerId === 'object' ? r.customerId.mobile : ''), hideOnMobile: true },
    { key: 'amount', header: 'Promised', align: 'right', cell: (r) => formatLkr(r.promise?.amountCents) },
    { key: 'paid', header: 'Paid', align: 'right', cell: (r) => formatLkr(r.promise?.paidCents ?? 0), hideOnMobile: true },
    { key: 'by', header: 'Taken by', cell: (r) => refName(r.createdBy), hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.promise?.status} /> },
  ];
  return (
    <>
      <PageHeader title="Promises to pay" description="Kept when receipts on or before the promised date cover the amount; broken otherwise" />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Loan number">
        <NativeSelect className="sm:w-40" value={values.status ?? ''} onChange={(e) => set({ status: e.target.value })} placeholder="Any status" options={toOptions(['PENDING', 'KEPT', 'BROKEN', 'SUPERSEDED'], humanize)} />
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
        meta={query.data?.meta}
        onPageChange={(page) => set({ page }, false)}
        rowHref={(r) => `/loans/${r.loanId}?tab=collections`}
      />
    </>
  );
}
