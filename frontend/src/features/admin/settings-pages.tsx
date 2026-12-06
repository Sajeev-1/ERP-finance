import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { PageHeader } from '@/components/common/page-header';
import { QueryState } from '@/components/common/states';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect } from '@/components/forms/native-select';
import { useCan } from '@/hooks/use-auth';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiPut } from '@/lib/api/http';
import { formatLimit, humanize } from '@/lib/format';
import { useAccounts, type GlAccount } from '@/features/accounting/api';
import { DOCUMENT_CATEGORIES } from '@/features/shared/constants';

interface ArrearsBucket {
  code: string;
  label: string;
  minDpd: number;
  maxDpd: number | null;
}
interface SystemSettings {
  company: { name: string; legalName: string; registrationNo: string; address: string; phone: string; email: string; website: string; receiptFooter: string };
  locale: { currency: string; timezone: string; dateFormat: string; fiscalYearStartMonth: number };
  lending: { repaymentAllocationOrder: Array<'PENALTY' | 'INTEREST' | 'PRINCIPAL'>; defaultGraceDays: number; arrearsBuckets: ArrearsBucket[]; nplThresholdDpd: number; requireVerifiedKycForSubmission: boolean };
  kyc: { requiredDocuments: { INDIVIDUAL: string[]; CORPORATE: string[] } };
  glMapping: Record<'loanPrincipal' | 'interestIncome' | 'penaltyIncome' | 'processingFeeIncome' | 'documentationFeeIncome' | 'defaultCash' | 'retainedEarnings', string>;
  security: { passwordMinLength: number; maxFailedLogins: number; lockoutMinutes: number };
  hr: { weeklyOffDays: number[]; holidays: Array<{ date: string; name: string }>; leaveTypes: Array<{ code: string; label: string; daysPerYear: number; paid: boolean }> };
  payroll: {
    epfEmployeePct: number;
    epfEmployerPct: number;
    etfEmployerPct: number;
    overtimeHourlyDivisor: number;
    overtimeMultiplier: number;
    noPayDivisor: number;
    apitSlabs: Array<{ upToCents: number | null; ratePct: number }>;
    gl: Record<PayrollGlKey, string>;
  };
}

type PayrollGlKey = 'salaryExpense' | 'epfEmployerExpense' | 'etfExpense' | 'epfPayable' | 'etfPayable' | 'apitPayable' | 'salariesPayable' | 'staffLoans' | 'otherDeductionsPayable';

function useSaveSection<K extends keyof SystemSettings>(section: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (value: SystemSettings[K]) => apiPut(`/settings/${section}`, value),
    onSuccess: () => {
      toast.success('Settings saved');
      void qc.invalidateQueries({ queryKey: ['settings'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

function SaveBar({ pending, disabled, onSave }: { pending: boolean; disabled?: boolean; onSave: () => void }) {
  const canManage = useCan('settings.manage');
  if (!canManage) return <p className="text-sm text-muted-foreground">Read-only: you need settings.manage to change these.</p>;
  return (
    <div className="flex justify-end">
      <Button disabled={pending || disabled} onClick={onSave}>
        {pending && <Loader2 className="animate-spin" />} Save
      </Button>
    </div>
  );
}

function CompanyForm({ initial }: { initial: SystemSettings['company'] }) {
  const [f, setF] = useState(initial);
  const save = useSaveSection<'company'>('company');
  const field = (key: keyof typeof f, label: string, props: Record<string, unknown> = {}) => (
    <Field label={label}>
      <Input value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} {...props} />
    </Field>
  );
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Company profile</CardTitle>
        <CardDescription>Printed on receipts, statements and reports.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {field('name', 'Trading name')}
          {field('legalName', 'Legal name')}
          {field('registrationNo', 'Registration number')}
          {field('phone', 'Phone')}
          {field('email', 'E-mail', { type: 'email' })}
          {field('website', 'Website')}
          <Field label="Address" className="sm:col-span-2">
            <Textarea rows={2} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
          </Field>
          <Field label="Receipt footer" className="sm:col-span-2">
            <Textarea rows={2} value={f.receiptFooter} onChange={(e) => setF({ ...f, receiptFooter: e.target.value })} />
          </Field>
        </div>
        <SaveBar pending={save.isPending} disabled={!f.name.trim()} onSave={() => save.mutate(f)} />
      </CardContent>
    </Card>
  );
}

function LendingForm({ initial }: { initial: SystemSettings['lending'] }) {
  const [f, setF] = useState(initial);
  const save = useSaveSection<'lending'>('lending');
  const move = (i: number, d: -1 | 1) => {
    const order = [...f.repaymentAllocationOrder];
    [order[i], order[i + d]] = [order[i + d], order[i]];
    setF({ ...f, repaymentAllocationOrder: order });
  };
  const setBucket = (i: number, patch: Partial<ArrearsBucket>) => setF({ ...f, arrearsBuckets: f.arrearsBuckets.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  // Buckets must be contiguous from 0 with only the last one open-ended.
  const bucketsValid = f.arrearsBuckets.every((b, i, all) => (i === 0 ? b.minDpd === 0 : b.minDpd === (all[i - 1].maxDpd ?? -2) + 1) && (i === all.length - 1 ? b.maxDpd === null : b.maxDpd !== null && b.maxDpd >= b.minDpd));
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Lending rules</CardTitle>
        <CardDescription>Apply to all products. Changes take effect on the next receipt or arrears run.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Default grace days">
            <Input type="number" min={0} value={f.defaultGraceDays} onChange={(e) => setF({ ...f, defaultGraceDays: Number(e.target.value) })} />
          </Field>
          <Field label="NPL threshold (days past due)">
            <Input type="number" min={1} value={f.nplThresholdDpd} onChange={(e) => setF({ ...f, nplThresholdDpd: Number(e.target.value) })} />
          </Field>
          <Label className="flex items-center gap-2 self-end pb-2 font-normal">
            <Checkbox checked={f.requireVerifiedKycForSubmission} onCheckedChange={(v) => setF({ ...f, requireVerifiedKycForSubmission: v === true })} /> Require verified KYC to submit applications
          </Label>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">Repayment allocation order (within each installment, oldest first)</p>
          <ol className="flex flex-col gap-2 sm:flex-row">
            {f.repaymentAllocationOrder.map((c, i) => (
              <li key={c} className="flex items-center gap-1 rounded-lg border px-3 py-1.5 text-sm">
                <span className="mr-1 text-muted-foreground">{i + 1}.</span> {humanize(c)}
                <Button variant="ghost" size="icon-sm" aria-label={`Move ${c} earlier`} disabled={i === 0} onClick={() => move(i, -1)}>
                  <ArrowUp />
                </Button>
                <Button variant="ghost" size="icon-sm" aria-label={`Move ${c} later`} disabled={i === f.repaymentAllocationOrder.length - 1} onClick={() => move(i, 1)}>
                  <ArrowDown />
                </Button>
              </li>
            ))}
          </ol>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Arrears buckets</p>
          {f.arrearsBuckets.map((b, i) => (
            <div key={i} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[10rem_1fr_7rem_7rem]">
              <Field label="Code">
                <Input value={b.code} onChange={(e) => setBucket(i, { code: e.target.value.toUpperCase() })} />
              </Field>
              <Field label="Label">
                <Input value={b.label} onChange={(e) => setBucket(i, { label: e.target.value })} />
              </Field>
              <Field label="From DPD">
                <Input type="number" min={0} value={b.minDpd} onChange={(e) => setBucket(i, { minDpd: Number(e.target.value) })} />
              </Field>
              <Field label="To DPD">
                <Input type="number" min={0} placeholder="open" value={b.maxDpd ?? ''} onChange={(e) => setBucket(i, { maxDpd: e.target.value === '' ? null : Number(e.target.value) })} />
              </Field>
            </div>
          ))}
          {!bucketsValid && <p className="text-sm text-destructive">Buckets must start at 0, follow on without gaps, and only the last may be open-ended.</p>}
        </div>
        <SaveBar pending={save.isPending} disabled={!bucketsValid} onSave={() => save.mutate(f)} />
      </CardContent>
    </Card>
  );
}

function KycForm({ initial }: { initial: SystemSettings['kyc'] }) {
  const [f, setF] = useState(initial);
  const save = useSaveSection<'kyc'>('kyc');
  const toggle = (type: 'INDIVIDUAL' | 'CORPORATE', c: string, on: boolean) => setF({ requiredDocuments: { ...f.requiredDocuments, [type]: on ? [...f.requiredDocuments[type], c] : f.requiredDocuments[type].filter((d) => d !== c) } });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">KYC documents</CardTitle>
        <CardDescription>Documents that must be uploaded before a customer can be submitted for KYC verification.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {(['INDIVIDUAL', 'CORPORATE'] as const).map((t) => (
          <fieldset key={t} className="rounded-lg border p-3">
            <legend className="px-1 text-sm font-medium">{humanize(t)} customers</legend>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {DOCUMENT_CATEGORIES.map((c) => (
                <Label key={c} className="flex items-center gap-2 text-sm font-normal">
                  <Checkbox checked={f.requiredDocuments[t].includes(c)} onCheckedChange={(v) => toggle(t, c, v === true)} /> {humanize(c)}
                </Label>
              ))}
            </div>
          </fieldset>
        ))}
        <SaveBar pending={save.isPending} onSave={() => save.mutate(f)} />
      </CardContent>
    </Card>
  );
}

const GL_FIELDS: Array<[keyof SystemSettings['glMapping'], string, string]> = [
  ['loanPrincipal', 'Loans receivable', 'ASSET'],
  ['defaultCash', 'Default cash account', 'ASSET'],
  ['interestIncome', 'Interest income', 'INCOME'],
  ['penaltyIncome', 'Penalty income', 'INCOME'],
  ['processingFeeIncome', 'Processing fee income', 'INCOME'],
  ['documentationFeeIncome', 'Documentation fee income', 'INCOME'],
  ['retainedEarnings', 'Retained earnings', 'EQUITY'],
];

function GlForm({ initial }: { initial: SystemSettings['glMapping'] }) {
  const [f, setF] = useState(initial);
  const accounts = useAccounts();
  const save = useSaveSection<'glMapping'>('gl-mapping');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Default GL accounts</CardTitle>
        <CardDescription>Used by automatic postings unless a loan product overrides them.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {GL_FIELDS.map(([key, label, type]) => (
            <Field key={key} label={label}>
              <NativeSelect value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value })} options={(accounts.data ?? []).filter((a) => !a.isGroup && a.type === type).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }))} />
            </Field>
          ))}
        </div>
        <SaveBar pending={save.isPending} onSave={() => save.mutate(f)} />
      </CardContent>
    </Card>
  );
}

function SecurityForm({ initial }: { initial: SystemSettings['security'] }) {
  const [f, setF] = useState(initial);
  const save = useSaveSection<'security'>('security');
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Sign-in security</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Minimum password length" hint="At least 10">
            <Input type="number" min={10} max={128} value={f.passwordMinLength} onChange={(e) => setF({ ...f, passwordMinLength: Number(e.target.value) })} />
          </Field>
          <Field label="Failed sign-ins before lockout">
            <Input type="number" min={3} max={20} value={f.maxFailedLogins} onChange={(e) => setF({ ...f, maxFailedLogins: Number(e.target.value) })} />
          </Field>
          <Field label="Lockout duration (minutes)">
            <Input type="number" min={1} value={f.lockoutMinutes} onChange={(e) => setF({ ...f, lockoutMinutes: Number(e.target.value) })} />
          </Field>
        </div>
        <SaveBar pending={save.isPending} onSave={() => save.mutate(f)} />
      </CardContent>
    </Card>
  );
}

export function SettingsPage() {
  const query = useQuery({ queryKey: ['settings', 'all'], queryFn: () => apiGet<SystemSettings>('/settings') });
  return (
    <>
      <PageHeader title="System settings" description="Currency LKR · timezone Asia/Colombo · fiscal year April–March" />
      <QueryState query={query}>
        {(s) => (
          <Tabs defaultValue="company">
            <TabsList className="mb-3">
              <TabsTrigger value="company">Company</TabsTrigger>
              <TabsTrigger value="lending">Lending</TabsTrigger>
              <TabsTrigger value="kyc">KYC</TabsTrigger>
              <TabsTrigger value="gl">GL mapping</TabsTrigger>
              <TabsTrigger value="security">Security</TabsTrigger>
              <TabsTrigger value="hr">HR & payroll</TabsTrigger>
            </TabsList>
            <TabsContent value="company">
              <CompanyForm initial={s.company} />
            </TabsContent>
            <TabsContent value="lending">
              <LendingForm initial={s.lending} />
            </TabsContent>
            <TabsContent value="kyc">
              <KycForm initial={s.kyc} />
            </TabsContent>
            <TabsContent value="gl">
              <GlForm initial={s.glMapping} />
            </TabsContent>
            <TabsContent value="security">
              <SecurityForm initial={s.security} />
            </TabsContent>
            <TabsContent value="hr" className="space-y-4">
              <HrForm initial={s.hr} />
              <PayrollForm initial={s.payroll} />
            </TabsContent>
          </Tabs>
        )}
      </QueryState>
    </>
  );
}

// ── Approval workflow ────────────────────────────────────────────────────

interface Tier {
  name: string;
  maxAmountCents: number | null;
  roleCodes: string[];
}
interface Workflow {
  tiers: Tier[];
  requireRecommendation: boolean;
}

function WorkflowEditor({ initial, roles }: { initial: Workflow; roles: Array<{ code: string; name: string; approvalLimitCents: number }> }) {
  const qc = useQueryClient();
  const canManage = useCan('settings.manage');
  const [w, setW] = useState(initial);
  const save = useMutation({
    mutationFn: () => apiPut('/approvals/workflows/loan-application', w),
    onSuccess: () => {
      toast.success('Approval workflow saved. It applies to applications submitted from now on.');
      void qc.invalidateQueries({ queryKey: ['approvals'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const setTier = (i: number, patch: Partial<Tier>) => setW({ ...w, tiers: w.tiers.map((t, j) => (j === i ? { ...t, ...patch } : t)) });
  // Ascending limits; only the last tier is unlimited.
  const valid = w.tiers.length > 0 && w.tiers.every((t, i, all) => t.name.trim() && t.roleCodes.length > 0 && (i === all.length - 1 ? t.maxAmountCents === null : t.maxAmountCents !== null && (i === 0 || t.maxAmountCents > (all[i - 1].maxAmountCents ?? Infinity))));
  return (
    <div className="space-y-4">
      <Alert>
        <AlertDescription>
          An approver must hold one of the tier's roles, have <code>loans.approve</code>, an approval limit of at least the amount, and must not be the maker or recommender.
        </AlertDescription>
      </Alert>
      <Label className="flex items-center gap-2 font-normal">
        <Checkbox disabled={!canManage} checked={w.requireRecommendation} onCheckedChange={(v) => setW({ ...w, requireRecommendation: v === true })} /> Require a credit recommendation before approval
      </Label>
      {w.tiers.map((t, i) => (
        <Card key={i}>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-1 items-end gap-3 sm:grid-cols-[1fr_14rem_auto]">
              <Field label={`Tier ${i + 1} name`}>
                <Input disabled={!canManage} value={t.name} onChange={(e) => setTier(i, { name: e.target.value })} />
              </Field>
              <Field label="Up to amount" hint={i === w.tiers.length - 1 ? 'Last tier: no upper limit' : undefined}>
                {i === w.tiers.length - 1 ? <Input disabled value="Unlimited" /> : <MoneyInput disabled={!canManage} value={t.maxAmountCents} onChange={(v) => setTier(i, { maxAmountCents: v })} />}
              </Field>
              {canManage && (
                <Button variant="ghost" size="icon" aria-label={`Remove tier ${i + 1}`} disabled={w.tiers.length <= 1} onClick={() => setW({ ...w, tiers: w.tiers.filter((_, j) => j !== i).map((x, j, all) => (j === all.length - 1 ? { ...x, maxAmountCents: null } : x)) })}>
                  <Trash2 />
                </Button>
              )}
            </div>
            <div className="flex flex-wrap gap-3">
              {roles.map((r) => (
                <Label key={r.code} className="flex items-center gap-2 text-sm font-normal">
                  <Checkbox disabled={!canManage} checked={t.roleCodes.includes(r.code)} onCheckedChange={(v) => setTier(i, { roleCodes: v === true ? [...t.roleCodes, r.code] : t.roleCodes.filter((c) => c !== r.code) })} />
                  {r.name}
                  <span className="text-xs text-muted-foreground">({r.approvalLimitCents ? formatLimit(r.approvalLimitCents) : 'no limit set'})</span>
                </Label>
              ))}
            </div>
          </CardContent>
        </Card>
      ))}
      {canManage && (
        <div className="flex justify-between">
          <Button
            variant="outline"
            onClick={() => {
              const tiers = [...w.tiers];
              const last = tiers.pop()!;
              const prevMax = tiers.at(-1)?.maxAmountCents ?? 0;
              setW({ ...w, tiers: [...tiers, { ...last, maxAmountCents: prevMax * 2 || 100_000_000 }, { name: 'New tier', maxAmountCents: null, roleCodes: [] }] });
            }}
          >
            <Plus /> Add tier
          </Button>
          <Button disabled={!valid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Save workflow
          </Button>
        </div>
      )}
      {!valid && <p className="text-sm text-destructive">Each tier needs a name and at least one role, and limits must increase from tier to tier.</p>}
    </div>
  );
}

export function WorkflowPage() {
  const workflow = useQuery({ queryKey: ['approvals', 'workflow'], queryFn: () => apiGet<Workflow>('/approvals/workflows/loan-application') });
  const canRoles = useCan('roles.read');
  const roles = useQuery({ queryKey: ['roles'], queryFn: () => apiGet<Array<{ code: string; name: string; approvalLimitCents: number; permissions: string[] }>>('/roles'), enabled: canRoles });
  return (
    <>
      <PageHeader title="Loan approval workflow" description="Amount-based tiers decide who may approve a loan application" />
      <QueryState query={workflow}>
        {(w) => (
          <WorkflowEditor
            initial={w}
            roles={
              roles.data?.filter((r) => r.permissions.includes('loans.approve')) ??
              [...new Set(w.tiers.flatMap((t) => t.roleCodes))].map((code) => ({ code, name: humanize(code), approvalLimitCents: 0 }))
            }
          />
        )}
      </QueryState>
    </>
  );
}

// ── HR & payroll ─────────────────────────────────────────────────────────

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function HrForm({ initial }: { initial: SystemSettings['hr'] }) {
  const [f, setF] = useState(initial);
  const [holiday, setHoliday] = useState({ date: '', name: '' });
  const save = useSaveSection<'hr'>('hr');
  const year = new Date().getFullYear();
  const codes = f.leaveTypes.map((t) => t.code);
  const invalid = f.leaveTypes.some((t) => !/^[A-Z][A-Z0-9_]{1,19}$/.test(t.code) || !t.label.trim()) || new Set(codes).size !== codes.length || f.weeklyOffDays.length > 6;
  const addHoliday = () => {
    if (!holiday.date || !holiday.name.trim()) return;
    setF({ ...f, holidays: [...f.holidays.filter((h) => h.date !== holiday.date), { date: holiday.date, name: holiday.name.trim() }].sort((a, b) => a.date.localeCompare(b.date)) });
    setHoliday({ date: '', name: '' });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Working calendar & leave</CardTitle>
        <CardDescription>Leave days and no-pay days count working days only: weekly off days and the public holidays below are skipped.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="space-y-2">
          <Label>Weekly off days</Label>
          <div className="flex flex-wrap gap-2">
            {WEEKDAYS.map((d, i) => {
              const on = f.weeklyOffDays.includes(i);
              return (
                <button key={d} type="button" aria-pressed={on} onClick={() => setF({ ...f, weeklyOffDays: on ? f.weeklyOffDays.filter((x) => x !== i) : [...f.weeklyOffDays, i].sort((a, b) => a - b) })} className={`rounded-full border px-3 py-1 text-xs ${on ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>
                  {d}
                </button>
              );
            })}
          </div>
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Leave types</Label>
            <Button size="sm" variant="outline" onClick={() => setF({ ...f, leaveTypes: [...f.leaveTypes, { code: '', label: '', daysPerYear: 0, paid: true }] })}>
              <Plus /> Add leave type
            </Button>
          </div>
          <div className="space-y-2">
            {f.leaveTypes.map((t, i) => {
              const set = (patch: Partial<typeof t>) => setF({ ...f, leaveTypes: f.leaveTypes.map((x, j) => (j === i ? { ...x, ...patch } : x)) });
              return (
                <div key={i} className="flex flex-wrap items-center gap-2">
                  <Input aria-label={`Leave type ${i + 1} code`} className="w-32 font-mono uppercase" placeholder="CODE" value={t.code} maxLength={20} onChange={(e) => set({ code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '') })} />
                  <Input aria-label={`Leave type ${i + 1} name`} className="min-w-40 flex-1" placeholder="Name" value={t.label} maxLength={40} onChange={(e) => set({ label: e.target.value })} />
                  <Input aria-label={`Leave type ${i + 1} days per year`} className="w-24" type="number" min={0} max={366} step={0.5} value={t.daysPerYear} onChange={(e) => set({ daysPerYear: Number(e.target.value) })} />
                  <span className="text-xs text-muted-foreground">days/yr</span>
                  <Label className="flex items-center gap-1.5 text-xs font-normal">
                    <Checkbox checked={t.paid} onCheckedChange={(v) => set({ paid: v === true })} /> Paid
                  </Label>
                  <Button size="icon-sm" variant="ghost" aria-label={`Remove leave type ${t.label || i + 1}`} disabled={f.leaveTypes.length === 1} onClick={() => setF({ ...f, leaveTypes: f.leaveTypes.filter((_, j) => j !== i) })}>
                    <Trash2 />
                  </Button>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted-foreground">0 days a year means no fixed entitlement. Unpaid leave becomes no-pay days in payroll. Existing requests keep the name and paid flag they were made with.</p>
        </div>
        <div className="space-y-2">
          <Label>Public holidays</Label>
          <div className="flex flex-wrap items-center gap-2">
            <Input aria-label="Holiday date" type="date" className="w-44" value={holiday.date} onChange={(e) => setHoliday({ ...holiday, date: e.target.value })} />
            <Input aria-label="Holiday name" className="min-w-40 flex-1" placeholder={`e.g. Poya day, ${year}`} value={holiday.name} maxLength={80} onChange={(e) => setHoliday({ ...holiday, name: e.target.value })} onKeyDown={(e) => e.key === 'Enter' && addHoliday()} />
            <Button size="sm" variant="outline" disabled={!holiday.date || !holiday.name.trim()} onClick={addHoliday}>
              <Plus /> Add
            </Button>
          </div>
          {f.holidays.length === 0 ? (
            <p className="text-sm text-muted-foreground">No holidays yet. Add the gazetted public, bank and full-moon Poya holidays for the year.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
              {f.holidays.map((h) => (
                <li key={h.date} className="flex items-center justify-between gap-2 rounded-lg border px-3 py-1.5 text-sm">
                  <span>
                    <span className="font-medium tabular">{h.date}</span> <span className="text-muted-foreground">{h.name}</span>
                  </span>
                  <Button size="icon-xs" variant="ghost" aria-label={`Remove ${h.name}`} onClick={() => setF({ ...f, holidays: f.holidays.filter((x) => x.date !== h.date) })}>
                    <Trash2 />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <SaveBar pending={save.isPending} disabled={invalid} onSave={() => save.mutate(f)} />
      </CardContent>
    </Card>
  );
}

const PAYROLL_GL: Array<[PayrollGlKey, string, GlAccount['type']]> = [
  ['salaryExpense', 'Salaries & wages expense', 'EXPENSE'],
  ['epfEmployerExpense', 'EPF employer expense', 'EXPENSE'],
  ['etfExpense', 'ETF expense', 'EXPENSE'],
  ['epfPayable', 'EPF payable', 'LIABILITY'],
  ['etfPayable', 'ETF payable', 'LIABILITY'],
  ['apitPayable', 'APIT payable', 'LIABILITY'],
  ['salariesPayable', 'Salaries payable', 'LIABILITY'],
  ['otherDeductionsPayable', 'Other deductions payable', 'LIABILITY'],
  ['staffLoans', 'Staff loans (recovered)', 'ASSET'],
];

function PayrollForm({ initial }: { initial: SystemSettings['payroll'] }) {
  const [f, setF] = useState(initial);
  const accounts = useAccounts();
  const save = useSaveSection<'payroll'>('payroll');
  const slabs = f.apitSlabs;
  const slabError = slabs.some((s, i) => (i < slabs.length - 1 ? s.upToCents === null || s.upToCents <= (i ? (slabs[i - 1].upToCents ?? 0) : 0) : s.upToCents !== null));
  const num = (key: 'epfEmployeePct' | 'epfEmployerPct' | 'etfEmployerPct' | 'overtimeHourlyDivisor' | 'overtimeMultiplier' | 'noPayDivisor', label: string, hint?: string, step = 0.5) => (
    <Field label={label} hint={hint}>
      <Input type="number" step={step} min={0} value={f[key]} onChange={(e) => setF({ ...f, [key]: Number(e.target.value) })} />
    </Field>
  );
  const setSlab = (i: number, patch: Partial<(typeof slabs)[number]>) => setF({ ...f, apitSlabs: slabs.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  /** A new band goes just below the open-ended top band, LKR 500,000 above the previous limit. */
  const addSlab = () => {
    const top = slabs[slabs.length - 1];
    const prev = slabs.length > 1 ? (slabs[slabs.length - 2].upToCents ?? 0) : 0;
    setF({ ...f, apitSlabs: [...slabs.slice(0, -1), { upToCents: prev + 50_000_000, ratePct: top.ratePct }, top] });
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Payroll rules</CardTitle>
        <CardDescription>Statutory rates, overtime and no-pay formulas, APIT tax table and the accounts payroll posts to.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {num('epfEmployeePct', 'EPF employee %', 'Deducted from pay (8%)')}
          {num('epfEmployerPct', 'EPF employer %', 'Employer cost (12%)')}
          {num('etfEmployerPct', 'ETF employer %', 'Employer cost (3%)')}
          {num('overtimeHourlyDivisor', 'Overtime hourly divisor', 'Hourly rate = basic ÷ this (240)', 1)}
          {num('overtimeMultiplier', 'Overtime multiplier', 'Normal OT is 1.5×', 0.25)}
          {num('noPayDivisor', 'No-pay daily divisor', 'Daily rate = EPF-liable pay ÷ this (30)', 1)}
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <div>
              <Label>APIT tax table (annual, cumulative)</Label>
              <p className="text-xs text-muted-foreground">Monthly tax = tax on (monthly gross × 12) ÷ 12. Check against the current Inland Revenue tables before the first run.</p>
            </div>
            <Button size="sm" variant="outline" onClick={addSlab}>
              <Plus /> Add band
            </Button>
          </div>
          <div className="space-y-2">
            {slabs.map((s, i) => {
              const last = i === slabs.length - 1;
              const from = i ? (slabs[i - 1].upToCents ?? 0) : 0;
              return (
                <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="w-40 text-muted-foreground tabular">{from ? `Above ${formatLimit(from)}` : 'First'}</span>
                  {last ? (
                    <span className="w-44 text-muted-foreground">and above</span>
                  ) : (
                    <div className="w-44">
                      <MoneyInput aria-label={`APIT band ${i + 1} up to`} value={s.upToCents} onChange={(v) => setSlab(i, { upToCents: v })} />
                    </div>
                  )}
                  <Input aria-label={`APIT band ${i + 1} rate`} className="w-20" type="number" min={0} max={100} step={0.5} value={s.ratePct} onChange={(e) => setSlab(i, { ratePct: Number(e.target.value) })} />
                  <span className="text-muted-foreground">%</span>
                  {!last && slabs.length > 1 ? (
                    <Button size="icon-sm" variant="ghost" aria-label={`Remove APIT band ${i + 1}`} onClick={() => setF({ ...f, apitSlabs: slabs.filter((_, j) => j !== i) })}>
                      <Trash2 />
                    </Button>
                  ) : null}
                </div>
              );
            })}
          </div>
          {slabError ? <p className="text-xs text-destructive">Each band&apos;s upper limit must be higher than the one before.</p> : null}
        </div>
        <div className="space-y-2">
          <Label>Payroll GL accounts</Label>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {PAYROLL_GL.map(([key, label, type]) => (
              <Field key={key} label={label}>
                <NativeSelect value={f.gl[key]} onChange={(e) => setF({ ...f, gl: { ...f.gl, [key]: e.target.value } })} options={(accounts.data ?? []).filter((a) => !a.isGroup && a.type === type).map((a) => ({ value: a.code, label: `${a.code} — ${a.name}` }))} />
              </Field>
            ))}
          </div>
        </div>
        <SaveBar pending={save.isPending} disabled={slabError} onSave={() => save.mutate(f)} />
      </CardContent>
    </Card>
  );
}
