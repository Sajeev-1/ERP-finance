import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Loader2, Pencil, Plus, Printer, Send, Trash2, Undo2, XCircle } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { BranchFilter } from '@/components/common/branch-filter';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailList } from '@/components/common/detail-list';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { EmptyState, QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useAuth } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiDelete, apiGet, apiList, apiPost, apiPut } from '@/lib/api/http';
import { businessToday, formatAmount, formatDate, formatDateTime, formatLkr, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { idOf, refName } from '@/features/loans/api';
import { DocumentsPanel } from '@/features/documents/documents-panel';
import { useAccessibleBranches } from '@/features/shared/api';
import { useAccounts, type JournalEntry } from './api';

const STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'POSTED', 'REJECTED', 'REVERSED'];
const SOURCES = ['MANUAL', 'DISBURSEMENT', 'REPAYMENT', 'REPAYMENT_REVERSAL', 'REVERSAL', 'SYSTEM', 'PAYROLL', 'PAYROLL_PAYMENT'];
const branchCode = (b: JournalEntry['branchId']) => (typeof b === 'object' ? b.code : '');

// ── List ─────────────────────────────────────────────────────────────────

/** Unposted vouchers carry a provisional `DRAFT-<id>` number on the server; only posted numbers are shown. */
const postedNumber = (jvNumber?: string | null) => (jvNumber && !jvNumber.startsWith('DRAFT-') ? jvNumber : null);

export function JournalsPage() {
  const { values, set } = useListParams();
  const query = useQuery({ queryKey: ['accounting', 'journals', values], queryFn: () => apiList<JournalEntry>('/accounting/journals', values) });
  const columns: Column<JournalEntry>[] = [
    { key: 'no', header: 'JV', cell: (r) => (postedNumber(r.jvNumber) ? <span className="font-mono text-xs font-medium">{r.jvNumber}</span> : <span className="text-xs text-muted-foreground">Not posted</span>) },
    { key: 'date', header: 'Date', cell: (r) => formatDate(r.date) },
    { key: 'source', header: 'Source', cell: (r) => humanize(r.source), hideOnMobile: true },
    { key: 'narration', header: 'Narration', cell: (r) => <span className="line-clamp-1 max-w-96">{r.narration}</span> },
    { key: 'amount', header: 'Amount', align: 'right', cell: (r) => formatAmount(r.totalDebitCents) },
    { key: 'branch', header: 'Branch', cell: (r) => branchCode(r.branchId), hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <>
      <PageHeader
        title="Journal entries"
        description="System postings and manual vouchers. Manual vouchers need a second user's approval."
        actions={
          <Can perform="journals.create">
            <Button asChild>
              <Link to="/accounting/journals/new">
                <Plus /> New voucher
              </Link>
            </Button>
          </Can>
        }
      />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="JV number or narration">
        <NativeSelect className="sm:w-44" value={values.status ?? ''} onChange={(e) => set({ status: e.target.value })} placeholder="Any status" options={toOptions(STATUSES, humanize)} />
        <NativeSelect className="sm:w-44" value={values.source ?? ''} onChange={(e) => set({ source: e.target.value })} placeholder="Any source" options={toOptions(SOURCES, humanize)} />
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
        rowHref={(r) => `/accounting/journals/${r._id}`}
      />
    </>
  );
}

// ── Voucher form ─────────────────────────────────────────────────────────

interface LineState {
  key: number;
  accountId: string;
  debitCents: number | null;
  creditCents: number | null;
  description: string;
}
let lineKey = 0;
const blankLine = (): LineState => ({ key: ++lineKey, accountId: '', debitCents: null, creditCents: null, description: '' });

function JournalForm({ initial, submitting, onSubmit }: { initial?: JournalEntry; submitting: boolean; onSubmit: (body: object) => void }) {
  const navigate = useNavigate();
  const accounts = useAccounts();
  const branches = useAccessibleBranches();
  const [date, setDate] = useState(initial?.date.slice(0, 10) ?? businessToday());
  const [branchId, setBranchId] = useState(initial ? idOf(initial.branchId) : '');
  const [narration, setNarration] = useState(initial?.narration ?? '');
  const [lines, setLines] = useState<LineState[]>(() =>
    initial?.lines.length ? initial.lines.map((l) => ({ key: ++lineKey, accountId: l.accountId, debitCents: l.debitCents || null, creditCents: l.creditCents || null, description: l.description })) : [blankLine(), blankLine()],
  );
  const postable = (accounts.data ?? []).filter((a) => !a.isGroup);
  const update = (key: number, patch: Partial<LineState>) => setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  const dr = lines.reduce((t, l) => t + (l.debitCents ?? 0), 0);
  const cr = lines.reduce((t, l) => t + (l.creditCents ?? 0), 0);
  const filled = lines.filter((l) => l.accountId && ((l.debitCents ?? 0) > 0) !== ((l.creditCents ?? 0) > 0));
  const valid = narration.trim().length >= 3 && filled.length >= 2 && filled.length === lines.length && dr === cr && dr > 0;
  const submit = () =>
    onSubmit({
      date,
      narration,
      ...(branchId ? { branchId } : {}),
      lines: lines.map((l) => ({ accountId: l.accountId, debitCents: l.debitCents ?? 0, creditCents: l.creditCents ?? 0, ...(l.description ? { description: l.description } : {}) })),
    });
  return (
    <div className="space-y-4">
      <Card>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          <Field label="Voucher date" required>
            <Input type="date" max={businessToday()} value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="Branch" hint="Defaults to your branch">
            <NativeSelect value={branchId} placeholder="My branch" onChange={(e) => setBranchId(e.target.value)} options={(branches.data ?? []).map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` }))} />
          </Field>
          <Field label="Narration" required className="sm:col-span-3">
            <Textarea rows={2} value={narration} maxLength={500} onChange={(e) => setNarration(e.target.value)} />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Lines</CardTitle>
          <Button type="button" variant="outline" size="sm" disabled={lines.length >= 50} onClick={() => setLines((ls) => [...ls, blankLine()])}>
            <Plus /> Add line
          </Button>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="min-w-64">Account</TableHead>
                <TableHead className="min-w-48">Description</TableHead>
                <TableHead className="w-40 text-right">Debit</TableHead>
                <TableHead className="w-40 text-right">Credit</TableHead>
                <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {lines.map((l, i) => (
                <TableRow key={l.key}>
                  <TableCell>
                    <NativeSelect aria-label={`Line ${i + 1} account`} value={l.accountId} placeholder="Select…" onChange={(e) => update(l.key, { accountId: e.target.value })} options={postable.map((a) => ({ value: a._id, label: `${a.code} — ${a.name}` }))} />
                  </TableCell>
                  <TableCell>
                    <Input aria-label={`Line ${i + 1} description`} value={l.description} maxLength={200} onChange={(e) => update(l.key, { description: e.target.value })} />
                  </TableCell>
                  <TableCell>
                    <MoneyInput aria-label={`Line ${i + 1} debit`} value={l.debitCents} onChange={(v) => update(l.key, { debitCents: v, ...(v ? { creditCents: null } : {}) })} />
                  </TableCell>
                  <TableCell>
                    <MoneyInput aria-label={`Line ${i + 1} credit`} value={l.creditCents} onChange={(v) => update(l.key, { creditCents: v, ...(v ? { debitCents: null } : {}) })} />
                  </TableCell>
                  <TableCell>
                    <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove line ${i + 1}`} disabled={lines.length <= 2} onClick={() => setLines((ls) => ls.filter((x) => x.key !== l.key))}>
                      <Trash2 />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
            <TableFooter className="tabular">
              <TableRow>
                <TableCell colSpan={2} className="text-right">
                  {dr === cr ? (dr > 0 ? 'Balanced' : 'Totals') : <span className="text-destructive">Difference {formatLkr(Math.abs(dr - cr))}</span>}
                </TableCell>
                <TableCell className="text-right">{formatAmount(dr)}</TableCell>
                <TableCell className="text-right">{formatAmount(cr)}</TableCell>
                <TableCell />
              </TableRow>
            </TableFooter>
          </Table>
        </CardContent>
      </Card>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => navigate(-1)}>
          Cancel
        </Button>
        <Button disabled={!valid || submitting} onClick={submit}>
          {submitting && <Loader2 className="animate-spin" />} Save draft
        </Button>
      </div>
    </div>
  );
}

export function JournalCreatePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (body: object) => apiPost<JournalEntry>('/accounting/journals', body),
    onSuccess: (j) => {
      toast.success('Voucher saved as draft');
      void qc.invalidateQueries({ queryKey: ['accounting'] });
      navigate(`/accounting/journals/${j._id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'Journals', to: '/accounting/journals' }, { label: 'New voucher' }]} title="New journal voucher" description="Debits must equal credits. Saved as a draft, then submitted for approval by another user." />
      <JournalForm submitting={save.isPending} onSubmit={(b) => save.mutate(b)} />
    </>
  );
}

export function JournalEditPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['accounting', 'journals', id], queryFn: () => apiGet<JournalEntry>(`/accounting/journals/${id}`) });
  const save = useMutation({
    mutationFn: (body: object) => apiPut<JournalEntry>(`/accounting/journals/${id}`, body),
    onSuccess: () => {
      toast.success('Voucher updated');
      void qc.invalidateQueries({ queryKey: ['accounting'] });
      navigate(`/accounting/journals/${id}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <QueryState query={query}>
      {(j) => (
        <>
          <PageHeader breadcrumbs={[{ label: 'Journals', to: '/accounting/journals' }, { label: 'Edit draft' }]} title="Edit journal voucher" />
          {['DRAFT', 'REJECTED'].includes(j.status) && j.source === 'MANUAL' ? <JournalForm initial={j} submitting={save.isPending} onSubmit={(b) => save.mutate(b)} /> : <EmptyState title="Only draft or rejected manual vouchers can be edited" />}
        </>
      )}
    </QueryState>
  );
}

// ── Detail ───────────────────────────────────────────────────────────────

export function JournalDetailPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const navigate = useNavigate();
  const { user } = useAuth();
  const query = useQuery({ queryKey: ['accounting', 'journals', id], queryFn: () => apiGet<JournalEntry>(`/accounting/journals/${id}`) });
  const [reverseDate, setReverseDate] = useState(businessToday());
  const act = async (path: string, body: object, done: string) => {
    try {
      const res = await apiPost<JournalEntry | undefined>(`/accounting/journals/${id}/${path}`, body);
      toast.success(done);
      void qc.invalidateQueries({ queryKey: ['accounting'] });
      if (path === 'reverse' && res && typeof res === 'object' && '_id' in res && res._id !== id) navigate(`/accounting/journals/${res._id}`);
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  return (
    <QueryState query={query}>
      {(j) => {
        const manual = j.source === 'MANUAL';
        const isMaker = idOf(j.createdBy) === user?.id || idOf(j.submittedBy) === user?.id;
        return (
          <>
            <PageHeader
              breadcrumbs={[{ label: 'Journals', to: '/accounting/journals' }, { label: postedNumber(j.jvNumber) ?? 'Unposted voucher' }]}
              title={
                <span className="flex items-center gap-2">
                  {postedNumber(j.jvNumber) ?? 'Journal voucher'} <StatusBadge status={j.status} />
                </span>
              }
              description={`${humanize(j.source)} · ${formatDate(j.date)} · ${branchCode(j.branchId)}`}
              actions={
                <>
                  <Button variant="outline" className="no-print" onClick={() => window.print()}>
                    <Printer /> Print
                  </Button>
                  {manual && ['DRAFT', 'REJECTED'].includes(j.status) && (
                    <Can perform="journals.create">
                      <Button asChild variant="outline">
                        <Link to={`/accounting/journals/${id}/edit`}>
                          <Pencil /> Edit
                        </Link>
                      </Button>
                      <Button onClick={() => void act('submit', {}, 'Submitted for approval')}>
                        <Send /> Submit
                      </Button>
                      {j.status === 'DRAFT' && (
                        <ConfirmDialog
                          title="Discard this draft?"
                          destructive
                          confirmLabel="Discard"
                          onConfirm={async () => {
                            try {
                              await apiDelete(`/accounting/journals/${id}`);
                              toast.success('Draft discarded');
                              void qc.invalidateQueries({ queryKey: ['accounting'] });
                              navigate('/accounting/journals');
                            } catch (e) {
                              toast.error(errorMessage(e));
                            }
                          }}
                          trigger={
                            <Button variant="ghost">
                              <Trash2 /> Discard
                            </Button>
                          }
                        />
                      )}
                    </Can>
                  )}
                  {j.status === 'PENDING_APPROVAL' && (
                    <Can perform="journals.approve">
                      {isMaker ? (
                        <Button disabled variant="outline" title="Another user must approve a voucher you prepared">
                          Awaiting another approver
                        </Button>
                      ) : (
                        <>
                          <ConfirmDialog title="Approve and post?" description="The entry is posted to the ledger and can then only be corrected by reversal." confirmLabel="Approve & post" onConfirm={() => act('approve', {}, 'Voucher posted')} trigger={<Button><CheckCircle2 /> Approve</Button>} />
                          <ConfirmDialog title="Reject this voucher?" destructive reason="required" confirmLabel="Reject" onConfirm={(reason) => act('reject', { reason }, 'Voucher rejected')} trigger={<Button variant="destructive"><XCircle /> Reject</Button>} />
                        </>
                      )}
                    </Can>
                  )}
                  {manual && j.status === 'POSTED' && (
                    <Can perform="journals.approve">
                      <ConfirmDialog
                        title="Reverse this voucher?"
                        description="Posts an equal and opposite entry. Use the original date only if its period is still open."
                        destructive
                        reason="required"
                        confirmLabel="Reverse"
                        onConfirm={(reason) => act('reverse', { reason, date: reverseDate }, 'Reversal posted')}
                        trigger={
                          <Button variant="outline">
                            <Undo2 /> Reverse
                          </Button>
                        }
                      >
                        <Field label="Reversal date">
                          <Input type="date" max={businessToday()} value={reverseDate} onChange={(e) => setReverseDate(e.target.value)} />
                        </Field>
                      </ConfirmDialog>
                    </Can>
                  )}
                </>
              }
            />
            {j.status === 'REJECTED' && j.rejectionReason && (
              <Alert variant="destructive" className="mb-4">
                <AlertTitle>Rejected</AlertTitle>
                <AlertDescription>{j.rejectionReason}</AlertDescription>
              </Alert>
            )}
            <div className="grid grid-cols-1 gap-4">
              <Card>
                <CardContent className="space-y-4">
                  <DetailList
                    columns={3}
                    items={[
                      { label: 'Narration', value: j.narration, full: true },
                      { label: 'Prepared by', value: `${refName(j.createdBy)} · ${formatDateTime(j.createdAt)}` },
                      { label: 'Approved by', value: j.approvedBy ? refName(j.approvedBy) : manual ? '—' : 'System posting' },
                      { label: 'Posted', value: formatDateTime(j.postedAt) },
                      { label: 'Period', value: j.fiscalPeriodId ? `${j.fiscalPeriodId.name} (${humanize(j.fiscalPeriodId.status).toLowerCase()})` : '—' },
                      { label: 'Source reference', value: j.sourceRef?.number ?? '—' },
                      j.reversalOfId ? { label: 'Reverses', value: <Link to={`/accounting/journals/${j.reversalOfId}`} className="text-primary hover:underline">original entry</Link> } : null,
                      j.reversedById ? { label: 'Reversed by', value: <Link to={`/accounting/journals/${j.reversedById}`} className="text-primary hover:underline">reversing entry</Link> } : null,
                    ]}
                  />
                  <div className="overflow-x-auto rounded-lg border">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Account</TableHead>
                          <TableHead>Description</TableHead>
                          <TableHead className="text-right">Debit</TableHead>
                          <TableHead className="text-right">Credit</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody className="tabular">
                        {j.lines.map((l, i) => (
                          <TableRow key={i}>
                            <TableCell className={cn(l.creditCents > 0 && 'pl-8')}>
                              <span className="mr-2 font-mono text-xs text-muted-foreground">{l.accountCode}</span>
                              {l.accountName}
                            </TableCell>
                            <TableCell className="text-muted-foreground">{l.description}</TableCell>
                            <TableCell className="text-right">{l.debitCents ? formatAmount(l.debitCents) : ''}</TableCell>
                            <TableCell className="text-right">{l.creditCents ? formatAmount(l.creditCents) : ''}</TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                      <TableFooter className="tabular">
                        <TableRow>
                          <TableCell colSpan={2}>Total</TableCell>
                          <TableCell className="text-right">{formatAmount(j.totalDebitCents)}</TableCell>
                          <TableCell className="text-right">{formatAmount(j.totalCreditCents)}</TableCell>
                        </TableRow>
                      </TableFooter>
                    </Table>
                  </div>
                </CardContent>
              </Card>
              {manual && (
                <Card className="no-print">
                  <CardHeader>
                    <CardTitle className="text-base">Supporting documents</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DocumentsPanel entityType="JOURNAL_ENTRY" entityId={j._id} />
                  </CardContent>
                </Card>
              )}
            </div>
          </>
        );
      }}
    </QueryState>
  );
}
