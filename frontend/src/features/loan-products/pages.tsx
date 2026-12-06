import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Loader2, Pencil, Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiList, apiPatch, apiPost } from '@/lib/api/http';
import { formatLkr, humanize } from '@/lib/format';
import { DOCUMENT_CATEGORIES, LOAN_TYPES } from '@/features/shared/constants';
import { useAccounts } from '@/features/accounting/api';
import { useResettableState } from '@/hooks/use-dialog-state';

interface FeeRule {
  type: 'PERCENT' | 'FIXED';
  value: number;
}
interface LoanProduct {
  _id: string;
  code: string;
  name: string;
  description: string;
  loanType: string;
  interestMethod: 'FLAT' | 'REDUCING_BALANCE';
  annualInterestRate: number;
  repaymentFrequency: 'MONTHLY' | 'WEEKLY';
  minAmountCents: number;
  maxAmountCents: number;
  minTenure: number;
  maxTenure: number;
  processingFee?: FeeRule | null;
  documentationFee?: FeeRule | null;
  penaltyRatePerMonth: number;
  graceDays: number;
  minGuarantors: number;
  requiresCollateral: boolean;
  requiredDocuments: string[];
  glMapping?: Partial<Record<'loanPrincipal' | 'interestIncome' | 'penaltyIncome' | 'processingFeeIncome' | 'documentationFeeIncome', string>> | null;
  isActive: boolean;
}

const feeLabel = (f?: FeeRule | null) => (!f || !f.value ? '—' : f.type === 'PERCENT' ? `${f.value}%` : formatLkr(f.value));

function FeeInput({ label, value, onChange }: { label: string; value: FeeRule; onChange: (f: FeeRule) => void }) {
  return (
    <Field label={label}>
      <div className="flex gap-1">
        <NativeSelect className="w-24" aria-label={`${label} type`} value={value.type} onChange={(e) => onChange({ type: e.target.value as FeeRule['type'], value: 0 })} options={[{ value: 'PERCENT', label: '%' }, { value: 'FIXED', label: 'LKR' }]} />
        {value.type === 'PERCENT' ? (
          <Input type="number" step="0.01" min={0} aria-label={`${label} percent`} value={value.value} onChange={(e) => onChange({ ...value, value: Number(e.target.value) })} />
        ) : (
          <MoneyInput aria-label={`${label} amount`} value={value.value} onChange={(v) => onChange({ ...value, value: v ?? 0 })} />
        )}
      </div>
    </Field>
  );
}

const GL_KEYS = [
  ['loanPrincipal', 'Loans receivable', 'ASSET'],
  ['interestIncome', 'Interest income', 'INCOME'],
  ['penaltyIncome', 'Penalty income', 'INCOME'],
  ['processingFeeIncome', 'Processing fee income', 'INCOME'],
  ['documentationFeeIncome', 'Documentation fee income', 'INCOME'],
] as const;

function ProductDialog({ product }: { product?: LoanProduct }) {
  const qc = useQueryClient();
  const accounts = useAccounts();
  const [open, setOpen] = useState(false);
  const [f, setF, resetForm] = useResettableState(() => ({
    code: product?.code ?? '',
    name: product?.name ?? '',
    description: product?.description ?? '',
    loanType: product?.loanType ?? 'PERSONAL',
    interestMethod: product?.interestMethod ?? 'REDUCING_BALANCE',
    annualInterestRate: String(product?.annualInterestRate ?? 24),
    repaymentFrequency: product?.repaymentFrequency ?? 'MONTHLY',
    minAmountCents: product?.minAmountCents ?? 2_500_000 as number | null,
    maxAmountCents: product?.maxAmountCents ?? 200_000_000 as number | null,
    minTenure: String(product?.minTenure ?? 6),
    maxTenure: String(product?.maxTenure ?? 60),
    processingFee: product?.processingFee ?? ({ type: 'PERCENT', value: 2 } as FeeRule),
    documentationFee: product?.documentationFee ?? ({ type: 'FIXED', value: 150_000 } as FeeRule),
    penaltyRatePerMonth: String(product?.penaltyRatePerMonth ?? 3),
    graceDays: String(product?.graceDays ?? 3),
    minGuarantors: String(product?.minGuarantors ?? 0),
    requiresCollateral: product?.requiresCollateral ?? false,
    requiredDocuments: product?.requiredDocuments ?? ['NIC_FRONT', 'NIC_BACK', 'INCOME_PROOF'],
    glMapping: { ...product?.glMapping } as Record<string, string>,
    isActive: product?.isActive ?? true,
  }));
  const save = useMutation({
    mutationFn: () => {
      const glMapping = Object.fromEntries(Object.entries(f.glMapping).filter(([, v]) => v));
      const body = {
        name: f.name,
        description: f.description || (product ? '' : undefined),
        loanType: f.loanType,
        interestMethod: f.interestMethod,
        annualInterestRate: Number(f.annualInterestRate),
        repaymentFrequency: f.repaymentFrequency,
        minAmountCents: f.minAmountCents,
        maxAmountCents: f.maxAmountCents,
        minTenure: Number(f.minTenure),
        maxTenure: Number(f.maxTenure),
        processingFee: f.processingFee,
        documentationFee: f.documentationFee,
        penaltyRatePerMonth: Number(f.penaltyRatePerMonth),
        graceDays: Number(f.graceDays),
        minGuarantors: Number(f.minGuarantors),
        requiresCollateral: f.requiresCollateral,
        requiredDocuments: f.requiredDocuments,
        // On edit the mapping is always sent (the server replaces it), so clearing the last override sticks.
        ...(product || Object.keys(glMapping).length ? { glMapping } : {}),
      };
      return product ? apiPatch(`/loan-products/${product._id}`, { ...body, isActive: f.isActive }) : apiPost('/loan-products', { code: f.code, ...body });
    },
    onSuccess: () => {
      toast.success(product ? 'Product updated' : 'Product created');
      void qc.invalidateQueries({ queryKey: ['loan-products'] });
      setOpen(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggleDoc = (c: string, on: boolean) => setF({ ...f, requiredDocuments: on ? [...f.requiredDocuments, c] : f.requiredDocuments.filter((d) => d !== c) });
  const unit = f.repaymentFrequency === 'WEEKLY' ? 'weeks' : 'months';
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
        {product ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${product.name}`}>
            <Pencil />
          </Button>
        ) : (
          <Button>
            <Plus /> New product
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{product ? `Edit ${product.code}` : 'New loan product'}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">Changes apply to new applications only. Existing applications and loans keep the terms they were created with.</p>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Code" required hint="A–Z, 0–9 and dashes">
            <Input value={f.code} disabled={!!product} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="Name" required className="sm:col-span-2">
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
          <Field label="Loan type">
            <NativeSelect value={f.loanType} onChange={(e) => setF({ ...f, loanType: e.target.value })} options={toOptions(LOAN_TYPES, humanize)} />
          </Field>
          <Field label="Interest method">
            <NativeSelect value={f.interestMethod} onChange={(e) => setF({ ...f, interestMethod: e.target.value as LoanProduct['interestMethod'] })} options={toOptions(['REDUCING_BALANCE', 'FLAT'], humanize)} />
          </Field>
          <Field label="Annual rate (%)" required>
            <Input type="number" step="0.01" min={0} value={f.annualInterestRate} onChange={(e) => setF({ ...f, annualInterestRate: e.target.value })} />
          </Field>
          <Field label="Repayment frequency">
            <NativeSelect value={f.repaymentFrequency} onChange={(e) => setF({ ...f, repaymentFrequency: e.target.value as LoanProduct['repaymentFrequency'] })} options={toOptions(['MONTHLY', 'WEEKLY'], humanize)} />
          </Field>
          <Field label="Minimum amount" required>
            <MoneyInput value={f.minAmountCents} onChange={(v) => setF({ ...f, minAmountCents: v })} />
          </Field>
          <Field label="Maximum amount" required>
            <MoneyInput value={f.maxAmountCents} onChange={(v) => setF({ ...f, maxAmountCents: v })} />
          </Field>
          <Field label={`Min tenure (${unit})`} required>
            <Input type="number" min={1} value={f.minTenure} onChange={(e) => setF({ ...f, minTenure: e.target.value })} />
          </Field>
          <Field label={`Max tenure (${unit})`} required>
            <Input type="number" min={1} value={f.maxTenure} onChange={(e) => setF({ ...f, maxTenure: e.target.value })} />
          </Field>
          <FeeInput label="Processing fee" value={f.processingFee} onChange={(processingFee) => setF({ ...f, processingFee })} />
          <FeeInput label="Documentation fee" value={f.documentationFee} onChange={(documentationFee) => setF({ ...f, documentationFee })} />
          <Field label="Penalty (% per month on overdue)">
            <Input type="number" step="0.01" min={0} max={20} value={f.penaltyRatePerMonth} onChange={(e) => setF({ ...f, penaltyRatePerMonth: e.target.value })} />
          </Field>
          <Field label="Grace days">
            <Input type="number" min={0} value={f.graceDays} onChange={(e) => setF({ ...f, graceDays: e.target.value })} />
          </Field>
          <Field label="Minimum guarantors">
            <Input type="number" min={0} max={5} value={f.minGuarantors} onChange={(e) => setF({ ...f, minGuarantors: e.target.value })} />
          </Field>
          <Field label="Description" className="sm:col-span-3">
            <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </Field>
          <div className="space-y-2 sm:col-span-3">
            <p className="text-sm font-medium">Documents required before submission</p>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {DOCUMENT_CATEGORIES.map((c) => (
                <Label key={c} className="flex items-center gap-2 text-sm font-normal">
                  <Checkbox checked={f.requiredDocuments.includes(c)} onCheckedChange={(v) => toggleDoc(c, v === true)} /> {humanize(c)}
                </Label>
              ))}
            </div>
          </div>
          <div className="flex flex-wrap gap-4 sm:col-span-3">
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox checked={f.requiresCollateral} onCheckedChange={(v) => setF({ ...f, requiresCollateral: v === true })} /> Collateral required
            </Label>
            {product && (
              <Label className="flex items-center gap-2 font-normal">
                <Checkbox checked={f.isActive} onCheckedChange={(v) => setF({ ...f, isActive: v === true })} /> Active (offered for new applications)
              </Label>
            )}
          </div>
          <details className="rounded-lg border p-3 sm:col-span-3">
            <summary className="cursor-pointer text-sm font-medium">GL account overrides (optional)</summary>
            <p className="mt-1 text-xs text-muted-foreground">Leave blank to use the company defaults from System settings.</p>
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              {GL_KEYS.map(([key, label, type]) => (
                <Field key={key} label={label}>
                  <NativeSelect
                    value={f.glMapping[key] ?? ''}
                    placeholder="Company default"
                    onChange={(e) => setF({ ...f, glMapping: { ...f.glMapping, [key]: e.target.value } })}
                    options={(accounts.data ?? []).filter((a) => !a.isGroup && a.type === type).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }))}
                  />
                </Field>
              ))}
            </div>
          </details>
        </div>
        <DialogFooter>
          <Button disabled={save.isPending || !f.name.trim() || !f.code || !f.minAmountCents || !f.maxAmountCents} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function ProductsPage() {
  const { values, set } = useListParams();
  const query = useQuery({ queryKey: ['loan-products', 'list', values], queryFn: () => apiList<LoanProduct>('/loan-products', values) });
  const columns: Column<LoanProduct>[] = [
    { key: 'code', header: 'Code', cell: (r) => <span className="font-mono text-xs font-medium">{r.code}</span> },
    { key: 'name', header: 'Product', cell: (r) => r.name },
    { key: 'rate', header: 'Rate', cell: (r) => `${r.annualInterestRate}% ${r.interestMethod === 'FLAT' ? 'flat' : 'reducing'}` },
    { key: 'amount', header: 'Amount range', cell: (r) => `${formatLkr(r.minAmountCents)} – ${formatLkr(r.maxAmountCents)}`, hideOnMobile: true },
    { key: 'tenure', header: 'Tenure', cell: (r) => `${r.minTenure}–${r.maxTenure} ${r.repaymentFrequency === 'WEEKLY' ? 'wk' : 'mo'}`, hideOnMobile: true },
    { key: 'fees', header: 'Fees', cell: (r) => `${feeLabel(r.processingFee)} + ${feeLabel(r.documentationFee)}`, hideOnMobile: true },
    { key: 'penalty', header: 'Penalty', cell: (r) => `${r.penaltyRatePerMonth}%/mo · ${r.graceDays}d grace`, hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.isActive ? 'ACTIVE' : 'INACTIVE'} /> },
    { key: 'edit', header: '', cell: (r) => <Can perform="loanProducts.manage"><ProductDialog product={r} /></Can> },
  ];
  return (
    <>
      <PageHeader title="Loan products" description="Pricing, limits, fees and documentation rules" actions={<Can perform="loanProducts.manage"><ProductDialog /></Can>} />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Code or name" />
      <DataTable columns={columns} rows={query.data?.items} rowKey={(r) => r._id} loading={query.isPending} error={query.error} onRetry={() => void query.refetch()} meta={query.data?.meta} onPageChange={(page) => set({ page }, false)} />
    </>
  );
}
