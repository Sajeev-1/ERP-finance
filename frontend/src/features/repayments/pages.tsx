import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { HandCoins, Loader2, Printer, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Textarea } from '@/components/ui/textarea';
import { BranchFilter } from '@/components/common/branch-filter';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailList } from '@/components/common/detail-list';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useAuth } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { ApiError, errorMessage } from '@/lib/api/errors';
import { apiGet, apiList, apiPost } from '@/lib/api/http';
import { businessToday, formatAmount, formatDate, formatDateTime, formatLkr, humanize } from '@/lib/format';
import { useCashAccounts, usePublicSettings } from '@/features/shared/api';
import { PAYMENT_METHODS } from '@/features/shared/constants';
import { idOf, refName, type Loan, type Receipt } from '@/features/loans/api';
import { useResettableState } from '@/hooks/use-dialog-state';

// ── Receive payment ──────────────────────────────────────────────────────

export function RepaymentDialog({ loan }: { loan: Pick<Loan, '_id' | 'loanNumber' | 'customerName' | 'totalOutstandingCents' | 'arrearsAmountCents' | 'nextDueAmountCents' | 'nextDueDate'> }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const accounts = useCashAccounts();
  const today = businessToday();
  const suggested = loan.arrearsAmountCents > 0 ? loan.arrearsAmountCents : loan.nextDueAmountCents;
  const [amount, setAmount] = useState<number | null>(suggested || null);
  const [form, setForm, resetForm] = useResettableState(() => ({ paymentDate: today, paymentMethod: 'CASH', cashAccountCode: '', reference: '', notes: '' }));
  const save = useMutation({
    mutationFn: () =>
      apiPost<Receipt>('/repayments', {
        loanId: loan._id,
        amountCents: amount,
        paymentDate: form.paymentDate,
        paymentMethod: form.paymentMethod,
        cashAccountCode: form.cashAccountCode,
        ...(form.reference ? { reference: form.reference } : {}),
        ...(form.notes ? { notes: form.notes } : {}),
      }),
    onSuccess: (r) => {
      toast.success(`Receipt ${r.receiptNumber} issued`);
      void qc.invalidateQueries({ queryKey: ['loans'] });
      void qc.invalidateQueries({ queryKey: ['repayments'] });
      void qc.invalidateQueries({ queryKey: ['collections'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setOpen(false);
      navigate(`/repayments/${r._id}`);
    },
    onError: (e) => toast.error(e instanceof ApiError && e.code === 'OVERPAYMENT' ? `The amount exceeds the outstanding balance (${formatLkr(loan.totalOutstandingCents)} plus any penalty to date).` : errorMessage(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setAmount(suggested || null); resetForm(); save.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button>
          <HandCoins /> Receive payment
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Receive payment · {loan.loanNumber}</DialogTitle>
          <DialogDescription>{loan.customerName}. Allocated to the oldest installment first: penalty, then interest, then principal.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          {[
            { label: 'Arrears', value: loan.arrearsAmountCents },
            { label: `Next due ${loan.nextDueDate ? formatDate(loan.nextDueDate) : ''}`, value: loan.nextDueAmountCents },
            { label: 'Settle in full', value: loan.totalOutstandingCents },
          ].map((s) => (
            <button key={s.label} type="button" className="rounded-lg border px-2 py-2 hover:bg-muted disabled:opacity-50" disabled={!s.value} onClick={() => setAmount(s.value)}>
              <span className="block text-muted-foreground">{s.label}</span>
              <span className="tabular block font-medium">{formatLkr(s.value)}</span>
            </button>
          ))}
        </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Amount received" required>
            <MoneyInput value={amount} onChange={setAmount} autoFocus />
          </Field>
          <Field label="Value date" required>
            <Input type="date" max={today} value={form.paymentDate} onChange={(e) => setForm({ ...form, paymentDate: e.target.value })} />
          </Field>
          <Field label="Payment method" required>
            <NativeSelect value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} options={toOptions(PAYMENT_METHODS, humanize)} />
          </Field>
          <Field label="Received into" required>
            <NativeSelect placeholder="Select account…" value={form.cashAccountCode} onChange={(e) => setForm({ ...form, cashAccountCode: e.target.value })} options={(accounts.data ?? []).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }))} />
          </Field>
          <Field label="Reference" hint={form.paymentMethod === 'CASH' ? undefined : 'Cheque / slip / transfer number'} className="sm:col-span-2">
            <Input value={form.reference} maxLength={100} onChange={(e) => setForm({ ...form, reference: e.target.value })} />
          </Field>
          <Field label="Notes" className="sm:col-span-2">
            <Textarea rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button disabled={!amount || !form.cashAccountCode || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Issue receipt {amount ? formatLkr(amount) : ''}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Receipts list ────────────────────────────────────────────────────────

export function ReceiptsPage() {
  const { values, set } = useListParams();
  const query = useQuery({ queryKey: ['repayments', 'list', values], queryFn: () => apiList<Receipt>('/repayments', values) });
  const columns: Column<Receipt>[] = [
    { key: 'no', header: 'Receipt', cell: (r) => <span className="font-medium">{r.receiptNumber}</span> },
    { key: 'date', header: 'Date', cell: (r) => formatDate(r.paymentDate) },
    { key: 'loan', header: 'Loan', cell: (r) => r.loanNumber },
    { key: 'customer', header: 'Customer', cell: (r) => (typeof r.customerId === 'object' ? r.customerId.fullName : ''), hideOnMobile: true },
    { key: 'method', header: 'Method', cell: (r) => humanize(r.paymentMethod), hideOnMobile: true },
    { key: 'amount', header: 'Amount', align: 'right', cell: (r) => <span className={r.status === 'REVERSED' ? 'line-through opacity-60' : ''}>{formatLkr(r.amountCents)}</span> },
    { key: 'branch', header: 'Branch', cell: (r) => (typeof r.branchId === 'object' ? r.branchId.code : ''), hideOnMobile: true },
    { key: 'by', header: 'Cashier', cell: (r) => refName(r.createdBy), hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <>
      <PageHeader title="Receipts" description="Loan repayments received. Receive new payments from the loan account." />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Receipt, loan or reference">
        <Input type="date" aria-label="From" className="sm:w-40" value={values.from ?? ''} onChange={(e) => set({ from: e.target.value })} />
        <Input type="date" aria-label="To" className="sm:w-40" value={values.to ?? ''} onChange={(e) => set({ to: e.target.value })} />
        <NativeSelect className="sm:w-36" value={values.status ?? ''} onChange={(e) => set({ status: e.target.value })} placeholder="Any status" options={toOptions(['POSTED', 'REVERSED'], humanize)} />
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
        rowHref={(r) => `/repayments/${r._id}`}
      />
    </>
  );
}

// ── Receipt (printable) ──────────────────────────────────────────────────

type ReceiptDetail = Omit<Receipt, 'customerId' | 'branchId'> & {
  customerId: { _id: string; fullName: string; customerNumber: string; mobile: string; address?: { line1: string; city: string } };
  branchId: { _id: string; code: string; name: string; address?: { line1?: string; city?: string } | string; phone?: string };
  loan: { _id: string; loanNumber: string; product: { name: string }; totalOutstandingCents: number; status: string } | null;
};

export function ReceiptPage() {
  const { id = '' } = useParams();
  const qc = useQueryClient();
  const { user } = useAuth();
  const settings = usePublicSettings();
  const query = useQuery({ queryKey: ['repayments', id], queryFn: () => apiGet<ReceiptDetail>(`/repayments/${id}`) });
  const reverse = async (reason: string) => {
    try {
      await apiPost(`/repayments/${id}/reverse`, { reason });
      toast.success('Receipt reversed');
      void qc.invalidateQueries({ queryKey: ['repayments'] });
      void qc.invalidateQueries({ queryKey: ['loans'] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const company = settings.data?.company;
  return (
    <QueryState query={query}>
      {(r) => {
        const branchAddress = typeof r.branchId.address === 'object' ? [r.branchId.address?.line1, r.branchId.address?.city].filter(Boolean).join(', ') : r.branchId.address;
        return (
          <>
            <div className="no-print">
              <PageHeader
                breadcrumbs={[{ label: 'Receipts', to: '/repayments' }, { label: r.receiptNumber }]}
                title={
                  <span className="flex items-center gap-2">
                    {r.receiptNumber} <StatusBadge status={r.status} />
                  </span>
                }
                actions={
                  <>
                    <Button variant="outline" onClick={() => window.print()}>
                      <Printer /> Print
                    </Button>
                    {r.status === 'POSTED' && (
                      <Can perform="repayments.reverse">
                        {idOf(r.createdBy) === user?.id ? (
                          <Button variant="outline" disabled title="Another user must reverse a receipt you issued">
                            <Undo2 /> Reverse
                          </Button>
                        ) : (
                          <ConfirmDialog
                            title="Reverse this receipt?"
                            description="Balances are restored and a reversing journal entry is posted. The receipt stays on record as reversed."
                            destructive
                            reason="required"
                            confirmLabel="Reverse receipt"
                            onConfirm={reverse}
                            trigger={
                              <Button variant="destructive">
                                <Undo2 /> Reverse
                              </Button>
                            }
                          />
                        )}
                      </Can>
                    )}
                  </>
                }
              />
              {r.status === 'REVERSED' && (
                <Alert variant="destructive" className="mb-4">
                  <AlertTitle>Reversed {formatDateTime(r.reversedAt)} by {refName(r.reversedBy)}</AlertTitle>
                  <AlertDescription>{r.reversalReason}</AlertDescription>
                </Alert>
              )}
            </div>
            <Card className="mx-auto max-w-2xl print:border-0 print:shadow-none">
              <CardContent className="space-y-4 py-2">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-lg font-semibold">{company?.name ?? 'Finance ERP'}</p>
                    <p className="text-xs text-muted-foreground">
                      {r.branchId.name} branch{branchAddress ? ` · ${branchAddress}` : ''}
                      {r.branchId.phone ? ` · ${r.branchId.phone}` : ''}
                    </p>
                    {company?.registrationNo && <p className="text-xs text-muted-foreground">Reg. no {company.registrationNo}</p>}
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold tracking-wide uppercase">Official receipt</p>
                    <p className="font-mono text-sm">{r.receiptNumber}</p>
                    {r.status === 'REVERSED' && <p className="text-sm font-bold text-destructive">REVERSED</p>}
                  </div>
                </div>
                <Separator />
                <DetailList
                  items={[
                    { label: 'Received from', value: `${r.customerId.fullName} (${r.customerId.customerNumber})` },
                    { label: 'Date', value: formatDate(r.paymentDate) },
                    { label: 'Loan', value: <Link to={`/loans/${idOf(r.loanId)}`} className="text-primary hover:underline print:text-foreground">{r.loanNumber}</Link> },
                    { label: 'Product', value: r.loan?.product.name ?? '—' },
                    { label: 'Payment method', value: humanize(r.paymentMethod) },
                    { label: 'Reference', value: r.reference || '—' },
                  ]}
                />
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Inst.</TableHead>
                      <TableHead className="text-right">Penalty</TableHead>
                      <TableHead className="text-right">Interest</TableHead>
                      <TableHead className="text-right">Principal</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody className="tabular">
                    {(r.allocations ?? []).map((a) => (
                      <TableRow key={a.installmentNo}>
                        <TableCell>#{a.installmentNo}</TableCell>
                        <TableCell className="text-right">{formatAmount(a.penaltyCents)}</TableCell>
                        <TableCell className="text-right">{formatAmount(a.interestCents)}</TableCell>
                        <TableCell className="text-right">{formatAmount(a.principalCents)}</TableCell>
                      </TableRow>
                    ))}
                    <TableRow className="font-medium">
                      <TableCell>Total</TableCell>
                      <TableCell className="text-right">{formatAmount(r.penaltyCents)}</TableCell>
                      <TableCell className="text-right">{formatAmount(r.interestCents)}</TableCell>
                      <TableCell className="text-right">{formatAmount(r.principalCents)}</TableCell>
                    </TableRow>
                  </TableBody>
                </Table>
                <div className="flex items-end justify-between rounded-lg bg-muted/40 px-4 py-3">
                  <span className="text-sm">Amount received</span>
                  <span className="tabular text-2xl font-semibold">{formatLkr(r.amountCents)}</span>
                </div>
                {r.loan && r.status === 'POSTED' && <p className="text-sm text-muted-foreground">Balance outstanding after this receipt (current): {formatLkr(r.loan.totalOutstandingCents)}</p>}
                <div className="grid grid-cols-2 gap-8 pt-8 text-xs text-muted-foreground">
                  <div className="border-t pt-1">Cashier: {refName(r.createdBy)} · {formatDateTime(r.createdAt)}</div>
                  <div className="border-t pt-1 text-right">Customer signature</div>
                </div>
                {company?.receiptFooter && <p className="text-center text-xs text-muted-foreground">{company.receiptFooter}</p>}
                <p className="no-print text-xs text-muted-foreground">Journal: {typeof r.journalEntryId === 'object' && r.journalEntryId ? r.journalEntryId.jvNumber : '—'}</p>
              </CardContent>
            </Card>
          </>
        );
      }}
    </QueryState>
  );
}
