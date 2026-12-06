import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { Loader2, Plus, Trash2 } from 'lucide-react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { ErrorState, Spinner } from '@/components/common/states';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { useDebounce } from '@/hooks/use-debounce';
import { formatLkr, formatPercent, humanize } from '@/lib/format';
import { CustomerPicker, type PickedCustomer } from '@/features/customers/customer-picker';
import { useActiveProducts, useUserLookup } from '@/features/shared/api';
import { COLLATERAL_TYPES } from '@/features/shared/constants';
import { calculate } from './api';
import { ScheduleSummary, ScheduleTable } from './schedule-table';

const picked = z.object({ _id: z.string(), customerNumber: z.string(), fullName: z.string(), kycStatus: z.string().optional() });

const schema = z.object({
  customer: picked.nullable().refine((v) => v !== null, 'Select the applicant'),
  productId: z.string().min(1, 'Select a product'),
  requestedAmountCents: z.number({ message: 'Enter the amount' }).int().positive('Enter the amount').nullable().refine((v) => v !== null, 'Enter the amount'),
  tenure: z.coerce.number<string | number>().int().min(1, 'At least 1').max(520),
  purpose: z.string().trim().min(3, 'Describe the purpose').max(500),
  loanOfficerId: z.string().optional(),
  guarantors: z.array(z.object({ customer: picked.nullable().refine((v) => v !== null, 'Select the guarantor'), relationship: z.string().max(60).optional() })),
  collateral: z.array(
    z.object({
      type: z.string().min(1),
      description: z.string().trim().min(3, 'Describe the item').max(300),
      valueCents: z.number().int().nonnegative().nullable().optional(),
      reference: z.string().max(100).optional(),
    }),
  ),
});
export type ApplicationFormValues = z.input<typeof schema>;

export function toApplicationDto(v: ApplicationFormValues, isEdit: boolean) {
  return {
    ...(isEdit ? {} : { customerId: v.customer!._id }),
    productId: v.productId,
    requestedAmountCents: v.requestedAmountCents!,
    tenure: Number(v.tenure),
    purpose: v.purpose,
    ...(v.loanOfficerId ? { loanOfficerId: v.loanOfficerId } : {}),
    guarantors: v.guarantors.map((g) => ({ customerId: g.customer!._id, ...(g.relationship ? { relationship: g.relationship } : {}) })),
    collateral: v.collateral.map((c) => ({ type: c.type, description: c.description, ...(c.valueCents ? { valueCents: c.valueCents } : {}), ...(c.reference ? { reference: c.reference } : {}) })),
  };
}

export function ApplicationForm({ defaultValues, isEdit, submitting, onSubmit, onCancel }: { defaultValues: Partial<ApplicationFormValues>; isEdit?: boolean; submitting?: boolean; onSubmit: (v: ApplicationFormValues) => void; onCancel: () => void }) {
  const products = useActiveProducts();
  const officers = useUserLookup('loans.create');
  const form = useForm<ApplicationFormValues>({
    resolver: zodResolver(schema),
    defaultValues: { customer: null, productId: '', requestedAmountCents: null, tenure: 12, purpose: '', guarantors: [], collateral: [], ...defaultValues },
  });
  const guarantors = useFieldArray({ control: form.control, name: 'guarantors' });
  const collateral = useFieldArray({ control: form.control, name: 'collateral' });
  const err = form.formState.errors;

  const [productId, amount, tenure, customer, gList] = useWatch({ control: form.control, name: ['productId', 'requestedAmountCents', 'tenure', 'customer', 'guarantors'] });
  const product = products.data?.find((p) => p._id === productId);
  const calcInput = useDebounce({ productId, principalCents: amount ?? 0, tenure: Number(tenure) || 0 }, 400);
  const preview = useQuery({
    queryKey: ['loans', 'calculator', calcInput],
    queryFn: () => calculate(calcInput),
    enabled: !!calcInput.productId && calcInput.principalCents > 0 && calcInput.tenure > 0,
    retry: false,
  });
  const outOfRange =
    product &&
    ((amount != null && (amount < product.minAmountCents || amount > product.maxAmountCents)) || (Number(tenure) > 0 && (Number(tenure) < product.minTenure || Number(tenure) > product.maxTenure)));
  const excluded = [customer?._id, ...(gList ?? []).map((g) => g.customer?._id)].filter(Boolean) as string[];

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="grid grid-cols-1 gap-4 xl:grid-cols-5" noValidate>
      <div className="space-y-4 xl:col-span-3">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Applicant & facility</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Applicant" required error={err.customer?.message} className="sm:col-span-2" hint={customer?.kycStatus && customer.kycStatus !== 'VERIFIED' ? `KYC is ${humanize(customer.kycStatus).toLowerCase()}: it must be verified before submission` : undefined}>
              <Controller control={form.control} name="customer" render={({ field }) => <CustomerPicker value={(field.value as PickedCustomer | null) ?? null} onChange={field.onChange} excludeIds={excluded.filter((x) => x !== field.value?._id)} />} />
            </Field>
            <Field label="Loan product" required error={err.productId?.message}>
              <NativeSelect placeholder="Select…" options={(products.data ?? []).map((p) => ({ value: p._id, label: `${p.name} (${p.annualInterestRate}% ${humanize(p.interestMethod).toLowerCase()})` }))} {...form.register('productId')} />
            </Field>
            <Field label="Loan officer" hint="Defaults to you">
              <NativeSelect placeholder="Me" options={(officers.data ?? []).map((u) => ({ value: u._id, label: u.fullName }))} {...form.register('loanOfficerId')} />
            </Field>
            <Field label="Requested amount" required error={err.requestedAmountCents?.message} hint={product ? `${formatLkr(product.minAmountCents)} – ${formatLkr(product.maxAmountCents)}` : undefined}>
              <Controller control={form.control} name="requestedAmountCents" render={({ field }) => <MoneyInput value={field.value ?? null} onChange={field.onChange} />} />
            </Field>
            <Field label={product?.repaymentFrequency === 'WEEKLY' ? 'Tenure (weeks)' : 'Tenure (months)'} required error={err.tenure?.message} hint={product ? `${product.minTenure} – ${product.maxTenure}` : undefined}>
              <Input type="number" inputMode="numeric" min={1} {...form.register('tenure')} />
            </Field>
            <Field label="Purpose" required error={err.purpose?.message} className="sm:col-span-2">
              <Textarea rows={2} {...form.register('purpose')} />
            </Field>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">
              Guarantors {product ? <span className="text-sm font-normal text-muted-foreground">(minimum {product.minGuarantors})</span> : null}
            </CardTitle>
            <Button type="button" variant="outline" size="sm" disabled={guarantors.fields.length >= 5} onClick={() => guarantors.append({ customer: null, relationship: '' })}>
              <Plus /> Add
            </Button>
          </CardHeader>
          <CardContent className="space-y-3">
            {guarantors.fields.length === 0 && <p className="text-sm text-muted-foreground">No guarantors added. Guarantors must be registered, KYC-verified customers.</p>}
            {guarantors.fields.map((f, i) => (
              <div key={f.id} className="grid grid-cols-1 items-end gap-2 sm:grid-cols-[1fr_12rem_auto]">
                <Field label={`Guarantor ${i + 1}`} error={err.guarantors?.[i]?.customer?.message}>
                  <Controller control={form.control} name={`guarantors.${i}.customer`} render={({ field }) => <CustomerPicker value={(field.value as PickedCustomer | null) ?? null} onChange={field.onChange} excludeIds={excluded.filter((x) => x !== field.value?._id)} />} />
                </Field>
                <Field label="Relationship">
                  <Input placeholder="e.g. Brother" {...form.register(`guarantors.${i}.relationship`)} />
                </Field>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove guarantor ${i + 1}`} onClick={() => guarantors.remove(i)}>
                  <Trash2 />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <CardTitle className="text-base">Collateral {product?.requiresCollateral ? <span className="text-sm font-normal text-muted-foreground">(required)</span> : null}</CardTitle>
            <Button type="button" variant="outline" size="sm" disabled={collateral.fields.length >= 10} onClick={() => collateral.append({ type: 'VEHICLE', description: '', valueCents: null, reference: '' })}>
              <Plus /> Add
            </Button>
          </CardHeader>
          <CardContent className="space-y-4">
            {collateral.fields.length === 0 && <p className="text-sm text-muted-foreground">No collateral recorded.</p>}
            {collateral.fields.map((f, i) => (
              <div key={f.id} className="grid grid-cols-1 items-end gap-2 rounded-lg border p-3 sm:grid-cols-2 lg:grid-cols-[9rem_1fr_10rem_9rem_auto]">
                <Field label="Type">
                  <NativeSelect options={toOptions(COLLATERAL_TYPES, humanize)} {...form.register(`collateral.${i}.type`)} />
                </Field>
                <Field label="Description" error={err.collateral?.[i]?.description?.message}>
                  <Input placeholder="e.g. Toyota Aqua WP CAB-1234" {...form.register(`collateral.${i}.description`)} />
                </Field>
                <Field label="Market value">
                  <Controller control={form.control} name={`collateral.${i}.valueCents`} render={({ field }) => <MoneyInput value={field.value ?? null} onChange={field.onChange} />} />
                </Field>
                <Field label="Reference">
                  <Input placeholder="Deed / reg. no" {...form.register(`collateral.${i}.reference`)} />
                </Field>
                <Button type="button" variant="ghost" size="icon" aria-label={`Remove collateral ${i + 1}`} onClick={() => collateral.remove(i)}>
                  <Trash2 />
                </Button>
              </div>
            ))}
          </CardContent>
        </Card>

        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={submitting || !!outOfRange}>
            {submitting && <Loader2 className="animate-spin" />} {isEdit ? 'Save changes' : 'Save draft'}
          </Button>
        </div>
      </div>

      <Card className="h-fit xl:sticky xl:top-0 xl:col-span-2">
        <CardHeader>
          <CardTitle className="text-base">Repayment preview</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {outOfRange && <p className="text-sm text-destructive">The amount or tenure is outside the product limits.</p>}
          {!productId || !amount ? (
            <p className="text-sm text-muted-foreground">Choose a product and amount to see the installment and schedule.</p>
          ) : preview.isFetching && !preview.data ? (
            <Spinner label="Calculating…" />
          ) : preview.error ? (
            <ErrorState error={preview.error} />
          ) : preview.data ? (
            <>
              <ScheduleSummary result={preview.data} />
              {product && (
                <p className="text-xs text-muted-foreground">
                  {product.annualInterestRate}% p.a. {humanize(product.interestMethod).toLowerCase()} · {humanize(product.repaymentFrequency).toLowerCase()} · effective cost {formatPercent((preview.data.totalInterestCents / Math.max(1, amount)) * 100)} of principal
                </p>
              )}
              <ScheduleTable result={preview.data} maxHeight="max-h-80" />
            </>
          ) : null}
        </CardContent>
      </Card>
    </form>
  );
}
