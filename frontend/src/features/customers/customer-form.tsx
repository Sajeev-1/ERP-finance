import { zodResolver } from '@hookform/resolvers/zod';
import { Loader2 } from 'lucide-react';
import { useEffect } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { z } from 'zod';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { NicInput } from '@/components/forms/nic-input';
import { useAccessibleBranches, useReferenceData } from '@/features/shared/api';
import { GENDERS, LANGUAGES, MARITAL_STATUSES, TITLES } from '@/features/shared/constants';
import { humanize } from '@/lib/format';
import { parseNic } from '@/lib/nic';

const mobile = z.string().trim().regex(/^(?:\+94|0)7\d{8}$/, 'Use 07XXXXXXXX');
const optionalText = (max: number) => z.string().trim().max(max).optional();

export const customerSchema = z
  .object({
    type: z.enum(['INDIVIDUAL', 'CORPORATE']),
    branchId: z.string().optional(),
    title: z.string().optional(),
    fullName: z.string().trim().min(2, 'Enter the full name').max(200),
    nameWithInitials: optionalText(120),
    nic: z.string().optional(),
    dateOfBirth: z.string().optional(),
    gender: z.string().optional(),
    maritalStatus: z.string().optional(),
    occupation: optionalText(100),
    employer: optionalText(150),
    monthlyIncomeCents: z.number().int().nonnegative().nullable().optional(),
    businessRegNo: z.string().optional(),
    dateOfIncorporation: z.string().optional(),
    natureOfBusiness: optionalText(150),
    contactName: optionalText(150),
    contactDesignation: optionalText(100),
    contactMobile: z.union([z.literal(''), mobile]).optional(),
    mobile,
    phone: z.union([z.literal(''), z.string().regex(/^[0-9+\-\s]{9,15}$/, 'Invalid phone number')]).optional(),
    email: z.union([z.literal(''), z.string().email('Invalid e-mail')]).optional(),
    line1: z.string().trim().min(3, 'Enter the address').max(150),
    line2: optionalText(150),
    city: z.string().trim().min(2, 'Enter the city').max(80),
    district: z.string().min(1, 'Select the district'),
    province: z.string().min(1, 'Select the province'),
    postalCode: z.union([z.literal(''), z.string().regex(/^\d{5}$/, '5 digits')]).optional(),
    preferredLanguage: z.string().optional(),
  })
  .superRefine((v, ctx) => {
    if (v.type === 'INDIVIDUAL') {
      if (!v.nic || !parseNic(v.nic)) ctx.addIssue({ code: 'custom', path: ['nic'], message: 'Enter a valid NIC' });
    } else if (!v.businessRegNo || v.businessRegNo.trim().length < 3) {
      ctx.addIssue({ code: 'custom', path: ['businessRegNo'], message: 'Enter the business registration number' });
    }
  });
export type CustomerFormValues = z.infer<typeof customerSchema>;

/** Maps form values to the API DTO (drops empty optionals, nests address/contact). */
export function toCustomerDto(v: CustomerFormValues, isEdit: boolean) {
  const clean = (x: unknown) => (x === '' || x === undefined || x === null ? undefined : x);
  // On edit, an optional field the user emptied is sent as null so the server clears the stored value.
  const opt = (x: unknown) => (x === '' || x === undefined || x === null ? (isEdit ? null : undefined) : x);
  const individual = v.type === 'INDIVIDUAL';
  const dto: Record<string, unknown> = {
    type: isEdit ? undefined : v.type,
    branchId: isEdit ? undefined : clean(v.branchId),
    title: opt(v.title),
    fullName: v.fullName,
    nameWithInitials: opt(v.nameWithInitials),
    nic: clean(v.nic),
    dateOfBirth: individual ? clean(v.dateOfBirth) : undefined,
    gender: individual ? clean(v.gender) : undefined,
    maritalStatus: individual ? opt(v.maritalStatus) : undefined,
    occupation: individual ? opt(v.occupation) : undefined,
    employer: individual ? opt(v.employer) : undefined,
    monthlyIncomeCents: opt(v.monthlyIncomeCents),
    businessRegNo: individual ? undefined : clean(v.businessRegNo),
    dateOfIncorporation: individual ? undefined : clean(v.dateOfIncorporation),
    natureOfBusiness: individual ? undefined : opt(v.natureOfBusiness),
    contactPerson: individual ? undefined : v.contactName ? { name: v.contactName, designation: clean(v.contactDesignation), mobile: clean(v.contactMobile) } : opt(undefined),
    mobile: v.mobile,
    phone: opt(v.phone),
    email: opt(v.email),
    address: { line1: v.line1, line2: clean(v.line2), city: v.city, district: v.district, province: v.province, postalCode: clean(v.postalCode) },
    preferredLanguage: opt(v.preferredLanguage),
  };
  return Object.fromEntries(Object.entries(dto).filter(([, x]) => x !== undefined));
}

export function CustomerForm({ defaultValues, isEdit, submitting, onSubmit, onCancel }: { defaultValues: Partial<CustomerFormValues>; isEdit?: boolean; submitting?: boolean; onSubmit: (v: CustomerFormValues) => void; onCancel: () => void }) {
  const ref = useReferenceData();
  const branches = useAccessibleBranches();
  const form = useForm<CustomerFormValues>({ resolver: zodResolver(customerSchema), defaultValues: { type: 'INDIVIDUAL', ...defaultValues } });
  const err = form.formState.errors;
  const type = useWatch({ control: form.control, name: 'type' });
  const district = useWatch({ control: form.control, name: 'district' });
  const nic = useWatch({ control: form.control, name: 'nic' });

  // Province follows the district; DOB and gender are derived from the NIC.
  useEffect(() => {
    if (!district || !ref.data) return;
    const province = Object.entries(ref.data.provinces).find(([, ds]) => ds.includes(district))?.[0];
    if (province) form.setValue('province', province, { shouldValidate: true });
  }, [district, ref.data, form]);
  useEffect(() => {
    const info = nic ? parseNic(nic) : null;
    if (info && type === 'INDIVIDUAL') {
      if (info.dateOfBirth) form.setValue('dateOfBirth', info.dateOfBirth);
      form.setValue('gender', info.gender);
    }
  }, [nic, type, form]);

  const districts = (ref.data?.districts ?? []).slice().sort();
  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4" noValidate>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Identity</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Customer type" required>
            <NativeSelect disabled={isEdit} options={[{ value: 'INDIVIDUAL', label: 'Individual' }, { value: 'CORPORATE', label: 'Corporate / business' }]} {...form.register('type')} />
          </Field>
          {!isEdit && (
            <Field label="Branch" hint="Defaults to your branch">
              <NativeSelect placeholder="My branch" options={(branches.data ?? []).map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` }))} {...form.register('branchId')} />
            </Field>
          )}
          {type === 'INDIVIDUAL' && (
            <Field label="Title">
              <NativeSelect placeholder="—" options={toOptions(TITLES)} {...form.register('title')} />
            </Field>
          )}
          <Field label={type === 'INDIVIDUAL' ? 'Full name' : 'Registered name'} required error={err.fullName?.message} className="sm:col-span-2">
            <Input autoComplete="off" {...form.register('fullName')} />
          </Field>
          {type === 'INDIVIDUAL' ? (
            <>
              <Field label="Name with initials">
                <Input {...form.register('nameWithInitials')} />
              </Field>
              <Field label="NIC" required error={err.nic?.message}>
                <Controller control={form.control} name="nic" render={({ field }) => <NicInput value={field.value ?? ''} onChange={field.onChange} />} />
              </Field>
              <Field label="Date of birth" hint="Derived from the NIC">
                <Input type="date" {...form.register('dateOfBirth')} />
              </Field>
              <Field label="Gender">
                <NativeSelect placeholder="—" options={toOptions(GENDERS, humanize)} {...form.register('gender')} />
              </Field>
              <Field label="Marital status">
                <NativeSelect placeholder="—" options={toOptions(MARITAL_STATUSES, humanize)} {...form.register('maritalStatus')} />
              </Field>
              <Field label="Occupation">
                <Input {...form.register('occupation')} />
              </Field>
              <Field label="Employer">
                <Input {...form.register('employer')} />
              </Field>
            </>
          ) : (
            <>
              <Field label="Business registration no." required error={err.businessRegNo?.message}>
                <Input placeholder="PV 12345" {...form.register('businessRegNo')} />
              </Field>
              <Field label="Date of incorporation">
                <Input type="date" {...form.register('dateOfIncorporation')} />
              </Field>
              <Field label="Nature of business">
                <Input {...form.register('natureOfBusiness')} />
              </Field>
              <Field label="Contact person">
                <Input {...form.register('contactName')} />
              </Field>
              <Field label="Contact designation">
                <Input {...form.register('contactDesignation')} />
              </Field>
              <Field label="Contact mobile" error={err.contactMobile?.message}>
                <Input inputMode="tel" {...form.register('contactMobile')} />
              </Field>
            </>
          )}
          <Field label={type === 'INDIVIDUAL' ? 'Monthly income' : 'Monthly turnover'}>
            <Controller control={form.control} name="monthlyIncomeCents" render={({ field }) => <MoneyInput value={field.value ?? null} onChange={field.onChange} />} />
          </Field>
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Contact & address</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Mobile" required error={err.mobile?.message}>
            <Input inputMode="tel" placeholder="07XXXXXXXX" {...form.register('mobile')} />
          </Field>
          <Field label="Landline" error={err.phone?.message}>
            <Input inputMode="tel" {...form.register('phone')} />
          </Field>
          <Field label="E-mail" error={err.email?.message}>
            <Input type="email" {...form.register('email')} />
          </Field>
          <Field label="Address line 1" required error={err.line1?.message} className="sm:col-span-2">
            <Input {...form.register('line1')} />
          </Field>
          <Field label="Address line 2">
            <Input {...form.register('line2')} />
          </Field>
          <Field label="City" required error={err.city?.message}>
            <Input {...form.register('city')} />
          </Field>
          <Field label="District" required error={err.district?.message}>
            <NativeSelect placeholder="Select…" options={toOptions(districts)} {...form.register('district')} />
          </Field>
          <Field label="Province" required error={err.province?.message}>
            <NativeSelect placeholder="—" options={toOptions(Object.keys(ref.data?.provinces ?? {}))} {...form.register('province')} />
          </Field>
          <Field label="Postal code" error={err.postalCode?.message}>
            <Input inputMode="numeric" maxLength={5} {...form.register('postalCode')} />
          </Field>
          <Field label="Preferred language">
            <NativeSelect placeholder="—" options={toOptions(LANGUAGES, humanize)} {...form.register('preferredLanguage')} />
          </Field>
        </CardContent>
      </Card>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" disabled={submitting}>
          {submitting && <Loader2 className="animate-spin" />} {isEdit ? 'Save changes' : 'Register customer'}
        </Button>
      </div>
    </form>
  );
}
