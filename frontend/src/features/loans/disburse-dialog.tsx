import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Banknote, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { DetailList } from '@/components/common/detail-list';
import { Field } from '@/components/forms/field';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { errorMessage } from '@/lib/api/errors';
import { apiPost } from '@/lib/api/http';
import { businessToday, formatLkr, humanize } from '@/lib/format';
import { useCashAccounts } from '@/features/shared/api';
import { PAYMENT_METHODS } from '@/features/shared/constants';
import type { LoanApplication } from './api';
import { useResettableState } from '@/hooks/use-dialog-state';

/** Pays out an approved application: creates the loan, its schedule and the GL posting in one transaction. */
export function DisburseDialog({ app }: { app: LoanApplication }) {
  const [open, setOpen] = useState(false);
  const qc = useQueryClient();
  const navigate = useNavigate();
  const accounts = useCashAccounts();
  const today = businessToday();
  const [form, setForm, resetForm] = useResettableState(() => ({ date: today, firstDueDate: '', paymentMethod: 'BANK_TRANSFER', cashAccountCode: '', reference: '', notes: '' }));
  const principal = app.approvedAmountCents ?? app.requestedAmountCents;
  const fees = app.processingFeeCents + app.documentationFeeCents;
  const save = useMutation({
    mutationFn: () =>
      apiPost<{ loanId: string; loanNumber: string; disbursementNumber: string }>('/disbursements', {
        applicationId: app._id,
        date: form.date,
        paymentMethod: form.paymentMethod,
        cashAccountCode: form.cashAccountCode,
        ...(form.firstDueDate ? { firstDueDate: form.firstDueDate } : {}),
        ...(form.reference ? { reference: form.reference } : {}),
        ...(form.notes ? { notes: form.notes } : {}),
      }),
    onSuccess: (res) => {
      toast.success(`Loan ${res.loanNumber} disbursed (${res.disbursementNumber})`);
      void qc.invalidateQueries({ queryKey: ['loan-applications'] });
      void qc.invalidateQueries({ queryKey: ['loans'] });
      void qc.invalidateQueries({ queryKey: ['dashboard'] });
      setOpen(false);
      navigate(`/loans/${res.loanId}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const needsRef = form.paymentMethod !== 'CASH';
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
        <Button>
          <Banknote /> Disburse
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Disburse {app.applicationNumber}</DialogTitle>
          <DialogDescription>Creates the loan account and repayment schedule and posts the journal entry.</DialogDescription>
        </DialogHeader>
        <DetailList
          columns={2}
          className="rounded-lg border bg-muted/30 p-3"
          items={[
            { label: 'Principal', value: formatLkr(principal) },
            { label: 'Fees deducted', value: formatLkr(fees) },
            { label: 'Net payable to customer', value: <span className="font-semibold">{formatLkr(principal - fees)}</span> },
            { label: 'Tenure', value: `${app.approvedTenure ?? app.tenure} ${app.product.repaymentFrequency === 'WEEKLY' ? 'weeks' : 'months'}` },
          ]}
        />
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Value date" required hint="Cannot be in the future">
            <Input type="date" max={today} value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} />
          </Field>
          <Field label="First due date" hint="Optional: defaults to one period later">
            <Input type="date" min={form.date} value={form.firstDueDate} onChange={(e) => setForm({ ...form, firstDueDate: e.target.value })} />
          </Field>
          <Field label="Payment method" required>
            <NativeSelect value={form.paymentMethod} onChange={(e) => setForm({ ...form, paymentMethod: e.target.value })} options={toOptions(PAYMENT_METHODS, humanize)} />
          </Field>
          <Field label="Paid from" required>
            <NativeSelect placeholder="Select account…" value={form.cashAccountCode} onChange={(e) => setForm({ ...form, cashAccountCode: e.target.value })} options={(accounts.data ?? []).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }))} />
          </Field>
          <Field label={needsRef ? 'Cheque / transfer reference' : 'Reference'} required={needsRef} className="sm:col-span-2">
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
          <Button disabled={!form.cashAccountCode || !form.date || (needsRef && !form.reference.trim()) || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Confirm disbursement
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
