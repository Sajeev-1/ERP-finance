import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Banknote, Briefcase, Loader2, Pencil, Plus, Trash2, UserCog, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { BranchFilter } from '@/components/common/branch-filter';
import { DetailList } from '@/components/common/detail-list';
import { InitialsAvatar, PersonCell } from '@/components/common/initials-avatar';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { StatCard } from '@/components/common/stat-card';
import { EmptyState, QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { NicInput } from '@/components/forms/nic-input';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useAuth, useCan } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiList, apiPatch, apiPost } from '@/lib/api/http';
import { businessToday, formatDate, formatLkr, humanize } from '@/lib/format';
import { parseNic } from '@/lib/nic';
import { useAccessibleBranches, useUserLookup } from '@/features/shared/api';
import { branchCode, EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, formatDays, monthName, type Employee, type LeaveBalance, type LeaveRequest, type Payslip, type SalaryStructure } from './api';
import { LeaveRequestDialog } from './leave-pages';

const TITLES = ['Mr', 'Mrs', 'Ms', 'Miss', 'Dr', 'Rev', 'Prof'];
const MOBILE = /^(?:\+94|0)7\d{8}$/;

// ── List ─────────────────────────────────────────────────────────────────

export function EmployeesPage() {
  const { values, set } = useListParams({ status: 'ACTIVE' });
  const query = useQuery({ queryKey: ['hr', 'employees', values], queryFn: () => apiList<Employee>('/hr/employees', values) });
  const departments = useQuery({ queryKey: ['hr', 'departments'], queryFn: () => apiGet<string[]>('/hr/employees/departments'), staleTime: 60_000 });
  const columns: Column<Employee>[] = [
    { key: 'no', header: 'Employee', sortKey: 'employeeNumber', cell: (r) => <span className="font-medium text-primary">{r.employeeNumber}</span> },
    { key: 'name', header: 'Name', sortKey: 'fullName', cell: (r) => <PersonCell name={r.fullName} sub={r.designation} /> },
    { key: 'dept', header: 'Department', cell: (r) => r.department || '—', hideOnMobile: true },
    { key: 'type', header: 'Type', cell: (r) => humanize(r.employmentType), hideOnMobile: true },
    { key: 'join', header: 'Joined', sortKey: 'joinDate', cell: (r) => formatDate(r.joinDate), hideOnMobile: true },
    { key: 'branch', header: 'Branch', cell: (r) => branchCode(r.branchId), hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <>
      <PageHeader
        eyebrow="HR & Payroll"
        title="Employees"
        description="Staff records, employment details and pay structure"
        actions={
          <Can perform={['employees.manage', 'employees.viewSensitive']}>
            <Button asChild>
              <Link to="/hr/employees/new">
                <Plus /> New employee
              </Link>
            </Button>
          </Can>
        }
      />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Name, number, NIC or mobile">
        <NativeSelect className="sm:w-40" aria-label="Status" value={values.status ?? ''} placeholder="Any status" onChange={(e) => set({ status: e.target.value })} options={toOptions(EMPLOYEE_STATUSES, humanize)} />
        <NativeSelect className="sm:w-44" aria-label="Department" value={values.department ?? ''} placeholder="All departments" onChange={(e) => set({ department: e.target.value })} options={(departments.data ?? []).map((d) => ({ value: d, label: d }))} />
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
        rowHref={(r) => `/hr/employees/${r._id}`}
        empty={<EmptyState icon={<Users />} title="No employees" description="Add staff to start tracking attendance, leave and payroll." />}
      />
    </>
  );
}

// ── Form ─────────────────────────────────────────────────────────────────

interface FormState {
  branchId: string;
  userId: string;
  title: string;
  fullName: string;
  nameWithInitials: string;
  nic: string;
  dateOfBirth: string;
  gender: string;
  mobile: string;
  email: string;
  address: string;
  department: string;
  designation: string;
  employmentType: string;
  joinDate: string;
  confirmationDate: string;
  epfEligible: boolean;
  epfNumber: string;
  salary: SalaryStructure;
  bank: { bankName: string; branchName: string; accountNumber: string; accountName: string };
}

function initialForm(e?: Employee): FormState {
  return {
    branchId: e ? (typeof e.branchId === 'object' ? e.branchId._id : e.branchId) : '',
    userId: e?.userId ? (typeof e.userId === 'object' ? e.userId._id : e.userId) : '',
    title: e?.title ?? '',
    fullName: e?.fullName ?? '',
    nameWithInitials: e?.nameWithInitials ?? '',
    nic: e && !e.nicMasked ? (e.nic ?? '') : '',
    dateOfBirth: e?.dateOfBirth?.slice(0, 10) ?? '',
    gender: e?.gender ?? '',
    mobile: e?.mobile ?? '',
    email: e?.email ?? '',
    address: e?.address ?? '',
    department: e?.department ?? '',
    designation: e?.designation ?? '',
    employmentType: e?.employmentType ?? 'PROBATION',
    joinDate: e?.joinDate.slice(0, 10) ?? businessToday(),
    confirmationDate: e?.confirmationDate?.slice(0, 10) ?? '',
    epfEligible: e?.epfEligible ?? true,
    epfNumber: e?.epfNumber ?? '',
    salary: e?.salary ?? { basicCents: 0, allowances: [], deductions: [] },
    bank: { bankName: '', branchName: '', accountNumber: '', accountName: '', ...e?.bank },
  };
}

function validate(f: FormState, sensitive: boolean): Record<string, string> {
  const err: Record<string, string> = {};
  if (f.fullName.trim().length < 3) err.fullName = 'Enter the full name';
  if (!MOBILE.test(f.mobile.trim())) err.mobile = 'Use 07XXXXXXXX';
  if (f.email && !/^\S+@\S+\.\S+$/.test(f.email)) err.email = 'Not a valid e-mail';
  if (f.designation.trim().length < 2) err.designation = 'Enter the designation';
  if (!f.joinDate) err.joinDate = 'Required';
  if (f.confirmationDate && f.confirmationDate < f.joinDate) err.confirmationDate = 'Before the join date';
  if (sensitive) {
    if (f.nic && !parseNic(f.nic)) err.nic = 'Not a valid NIC';
    if (!f.salary.basicCents || f.salary.basicCents <= 0) err.basic = 'Enter the basic salary';
    if ([...f.salary.allowances, ...f.salary.deductions].some((l) => l.name.trim().length < 2 || !l.amountCents)) err.lines = 'Every allowance and deduction needs a name and an amount';
    if (f.bank.accountNumber && !/^[0-9-]{4,24}$/.test(f.bank.accountNumber)) err.account = 'Digits only (4–24)';
  }
  return err;
}

function toBody(f: FormState, sensitive: boolean, isEdit: boolean) {
  const empty = isEdit ? null : undefined;
  const opt = (v: string) => (v.trim() ? v.trim() : empty);
  return {
    ...(f.branchId ? { branchId: f.branchId } : {}),
    userId: f.userId || empty,
    title: f.title || empty,
    fullName: f.fullName.trim(),
    nameWithInitials: opt(f.nameWithInitials),
    mobile: f.mobile.trim(),
    email: opt(f.email),
    address: opt(f.address),
    department: opt(f.department),
    designation: f.designation.trim(),
    employmentType: f.employmentType,
    joinDate: f.joinDate,
    confirmationDate: f.confirmationDate || empty,
    epfEligible: f.epfEligible,
    epfNumber: opt(f.epfNumber),
    ...(f.dateOfBirth && !f.nic ? { dateOfBirth: f.dateOfBirth } : {}),
    ...(f.gender && !f.nic ? { gender: f.gender } : {}),
    ...(sensitive
      ? {
          nic: f.nic || empty,
          salary: {
            basicCents: f.salary.basicCents,
            allowances: f.salary.allowances.map((a) => ({ ...a, name: a.name.trim() })),
            deductions: f.salary.deductions.map((d) => ({ ...d, name: d.name.trim() })),
          },
          bank: Object.fromEntries(Object.entries(f.bank).map(([k, v]) => [k, v.trim()])),
        }
      : {}),
  };
}

function EmployeeForm({ employee, onSaved }: { employee?: Employee; onSaved: (e: Employee) => void }) {
  const navigate = useNavigate();
  const sensitive = useCan('employees.viewSensitive');
  const branches = useAccessibleBranches();
  const users = useUserLookup();
  const departments = useQuery({ queryKey: ['hr', 'departments'], queryFn: () => apiGet<string[]>('/hr/employees/departments'), staleTime: 60_000 });
  const [f, setF] = useState(() => initialForm(employee));
  const [tried, setTried] = useState(false);
  const errors = validate(f, sensitive);
  const err = (k: string) => (tried ? errors[k] : undefined);
  const nicInfo = f.nic ? parseNic(f.nic) : null;
  const save = useMutation({
    mutationFn: () => (employee ? apiPatch<Employee>(`/hr/employees/${employee._id}`, toBody(f, sensitive, true)) : apiPost<Employee>('/hr/employees', toBody(f, sensitive, false))),
    onSuccess: (e) => {
      toast.success(employee ? 'Employee updated' : `Employee ${e.employeeNumber} created`);
      onSaved(e);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const submit = () => {
    setTried(true);
    if (Object.keys(errors).length) {
      toast.error('Check the highlighted fields');
      return;
    }
    save.mutate();
  };
  const setSalary = (patch: Partial<SalaryStructure>) => setF({ ...f, salary: { ...f.salary, ...patch } });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Personal details</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Title">
            <NativeSelect value={f.title} placeholder="—" onChange={(e) => setF({ ...f, title: e.target.value })} options={TITLES.map((t) => ({ value: t, label: t }))} />
          </Field>
          <Field label="Full name" required error={err('fullName')} className="lg:col-span-2">
            <Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
          </Field>
          <Field label="Name with initials">
            <Input value={f.nameWithInitials} onChange={(e) => setF({ ...f, nameWithInitials: e.target.value })} />
          </Field>
          {sensitive ? (
            <Field label="NIC" error={err('nic')} hint={employee?.nicMasked ? 'Hidden' : undefined}>
              <NicInput value={f.nic} onChange={(nic) => setF({ ...f, nic })} />
            </Field>
          ) : null}
          {!nicInfo ? (
            <>
              <Field label="Date of birth">
                <Input type="date" value={f.dateOfBirth} max={businessToday()} onChange={(e) => setF({ ...f, dateOfBirth: e.target.value })} />
              </Field>
              <Field label="Gender">
                <NativeSelect value={f.gender} placeholder="—" onChange={(e) => setF({ ...f, gender: e.target.value })} options={toOptions(['MALE', 'FEMALE'], humanize)} />
              </Field>
            </>
          ) : null}
          <Field label="Mobile" required error={err('mobile')}>
            <Input inputMode="tel" placeholder="07XXXXXXXX" value={f.mobile} onChange={(e) => setF({ ...f, mobile: e.target.value })} />
          </Field>
          <Field label="E-mail" error={err('email')}>
            <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </Field>
          <Field label="Address" className="sm:col-span-2 lg:col-span-3">
            <Textarea rows={2} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} />
          </Field>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Employment</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Branch" hint={employee ? 'Changing it transfers the employee' : 'Defaults to your branch'}>
            <NativeSelect value={f.branchId} placeholder="My branch" onChange={(e) => setF({ ...f, branchId: e.target.value })} options={(branches.data ?? []).map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` }))} />
          </Field>
          <Field label="Department">
            <Input list="hr-departments" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} />
          </Field>
          <datalist id="hr-departments">
            {(departments.data ?? []).map((d) => (
              <option key={d} value={d} />
            ))}
          </datalist>
          <Field label="Designation" required error={err('designation')}>
            <Input value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} />
          </Field>
          <Field label="Employment type" required>
            <NativeSelect value={f.employmentType} onChange={(e) => setF({ ...f, employmentType: e.target.value })} options={toOptions(EMPLOYMENT_TYPES, humanize)} />
          </Field>
          <Field label="Join date" required error={err('joinDate')}>
            <Input type="date" value={f.joinDate} onChange={(e) => setF({ ...f, joinDate: e.target.value })} />
          </Field>
          <Field label="Confirmation date" error={err('confirmationDate')}>
            <Input type="date" value={f.confirmationDate} min={f.joinDate} onChange={(e) => setF({ ...f, confirmationDate: e.target.value })} />
          </Field>
          <Field label="Sign-in account" hint="Links self-service leave requests and payslips">
            <NativeSelect value={f.userId} placeholder="Not linked" onChange={(e) => setF({ ...f, userId: e.target.value })} options={(users.data ?? []).map((u) => ({ value: u._id, label: `${u.fullName} (${u.email})` }))} />
          </Field>
        </CardContent>
      </Card>

      {sensitive ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Pay structure</CardTitle>
            <CardDescription>Monthly amounts. Allowances marked EPF-liable count towards EPF and ETF and the no-pay rate.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <Field label="Basic salary" required error={err('basic')}>
                <MoneyInput value={f.salary.basicCents || null} onChange={(v) => setSalary({ basicCents: v ?? 0 })} />
              </Field>
              <Field label="EPF number">
                <Input value={f.epfNumber} onChange={(e) => setF({ ...f, epfNumber: e.target.value })} />
              </Field>
              <div className="flex items-end pb-2">
                <Label className="flex items-center gap-2 font-normal">
                  <Checkbox checked={f.epfEligible} onCheckedChange={(v) => setF({ ...f, epfEligible: v === true })} /> Covered by EPF and ETF
                </Label>
              </div>
            </div>
            <LineEditor
              title="Allowances"
              addLabel="Add allowance"
              lines={f.salary.allowances}
              onChange={(allowances) => setSalary({ allowances })}
              blank={{ name: '', amountCents: 0, epfLiable: false }}
              extra={(l, set) => (
                <Label className="flex items-center gap-2 text-xs font-normal whitespace-nowrap">
                  <Checkbox checked={l.epfLiable} onCheckedChange={(v) => set({ epfLiable: v === true })} /> EPF-liable
                </Label>
              )}
            />
            <LineEditor
              title="Fixed monthly deductions"
              addLabel="Add deduction"
              lines={f.salary.deductions}
              onChange={(deductions) => setSalary({ deductions })}
              blank={{ name: '', amountCents: 0, kind: 'OTHER' as const }}
              extra={(l, set) => (
                <NativeSelect aria-label="Deduction type" className="w-36" value={l.kind} onChange={(e) => set({ kind: e.target.value as 'STAFF_LOAN' | 'OTHER' })} options={[{ value: 'OTHER', label: 'Other' }, { value: 'STAFF_LOAN', label: 'Staff loan' }]} />
              )}
            />
            {err('lines') ? <p className="text-xs text-destructive">{err('lines')}</p> : null}
          </CardContent>
        </Card>
      ) : null}

      {sensitive ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Salary bank account</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Bank">
              <Input value={f.bank.bankName} onChange={(e) => setF({ ...f, bank: { ...f.bank, bankName: e.target.value } })} />
            </Field>
            <Field label="Bank branch">
              <Input value={f.bank.branchName} onChange={(e) => setF({ ...f, bank: { ...f.bank, branchName: e.target.value } })} />
            </Field>
            <Field label="Account number" error={err('account')}>
              <Input inputMode="numeric" value={f.bank.accountNumber} onChange={(e) => setF({ ...f, bank: { ...f.bank, accountNumber: e.target.value } })} />
            </Field>
            <Field label="Account name">
              <Input value={f.bank.accountName} onChange={(e) => setF({ ...f, bank: { ...f.bank, accountName: e.target.value } })} />
            </Field>
          </CardContent>
        </Card>
      ) : (
        <Alert>
          <AlertDescription>Pay structure, bank details and NIC are hidden: they need the employees.viewSensitive permission.</AlertDescription>
        </Alert>
      )}

      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={() => navigate(-1)}>
          Cancel
        </Button>
        <Button disabled={save.isPending} onClick={submit}>
          {save.isPending && <Loader2 className="animate-spin" />} {employee ? 'Save changes' : 'Create employee'}
        </Button>
      </div>
    </div>
  );
}

function LineEditor<T extends { name: string; amountCents: number }>({ title, addLabel, lines, onChange, blank, extra }: { title: string; addLabel: string; lines: T[]; onChange: (lines: T[]) => void; blank: T; extra: (line: T, set: (patch: Partial<T>) => void) => React.ReactNode }) {
  const update = (i: number, patch: Partial<T>) => onChange(lines.map((l, j) => (j === i ? { ...l, ...patch } : l)));
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">{title}</p>
        <Button type="button" size="sm" variant="outline" onClick={() => onChange([...lines, { ...blank }])}>
          <Plus /> {addLabel}
        </Button>
      </div>
      {lines.length === 0 ? <p className="text-sm text-muted-foreground">None</p> : null}
      {lines.map((l, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2">
          <Input aria-label={`${title} ${i + 1} name`} placeholder="Name" className="min-w-40 flex-1" value={l.name} onChange={(e) => update(i, { name: e.target.value } as Partial<T>)} />
          <div className="w-44">
            <MoneyInput aria-label={`${title} ${i + 1} amount`} value={l.amountCents || null} onChange={(v) => update(i, { amountCents: v ?? 0 } as Partial<T>)} />
          </div>
          {extra(l, (patch) => update(i, patch))}
          <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${title.toLowerCase()} ${i + 1}`} onClick={() => onChange(lines.filter((_, j) => j !== i))}>
            <Trash2 />
          </Button>
        </div>
      ))}
    </div>
  );
}

export function EmployeeCreatePage() {
  const navigate = useNavigate();
  const qc = useQueryClient();
  return (
    <>
      <PageHeader breadcrumbs={[{ label: 'Employees', to: '/hr/employees' }, { label: 'New' }]} title="New employee" />
      <EmployeeForm
        onSaved={(e) => {
          void qc.invalidateQueries({ queryKey: ['hr'] });
          navigate(`/hr/employees/${e._id}`, { replace: true });
        }}
      />
    </>
  );
}

export function EmployeeEditPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['hr', 'employees', id], queryFn: () => apiGet<Employee>(`/hr/employees/${id}`) });
  return (
    <QueryState query={query}>
      {(e) => (
        <>
          <PageHeader breadcrumbs={[{ label: 'Employees', to: '/hr/employees' }, { label: e.employeeNumber, to: `/hr/employees/${id}` }, { label: 'Edit' }]} title={`Edit ${e.fullName}`} />
          <EmployeeForm
            employee={e}
            onSaved={() => {
              void qc.invalidateQueries({ queryKey: ['hr'] });
              navigate(`/hr/employees/${id}`, { replace: true });
            }}
          />
        </>
      )}
    </QueryState>
  );
}

// ── Detail ───────────────────────────────────────────────────────────────

const sumLines = (lines: Array<{ amountCents: number }>) => lines.reduce((t, l) => t + l.amountCents, 0);

export function EmployeeDetailPage() {
  const { id = '' } = useParams();
  const canLeave = useCan('leave.read');
  const canPayroll = useCan('payroll.read');
  const query = useQuery({ queryKey: ['hr', 'employees', id], queryFn: () => apiGet<Employee>(`/hr/employees/${id}`) });
  return (
    <QueryState query={query}>
      {(e) => {
        const linked = e.userId && typeof e.userId === 'object' ? e.userId : null;
        return (
          <>
            <PageHeader
              breadcrumbs={[{ label: 'Employees', to: '/hr/employees' }, { label: e.employeeNumber }]}
              title={
                <span className="flex flex-wrap items-center gap-3">
                  <InitialsAvatar name={e.fullName} className="size-11 text-sm" />
                  <span>
                    {e.title ? `${e.title}. ` : ''}
                    {e.fullName}
                  </span>
                  <StatusBadge status={e.status} />
                </span>
              }
              description={`${e.employeeNumber} · ${e.designation}${e.department ? ` · ${e.department}` : ''} · ${branchCode(e.branchId)} · joined ${formatDate(e.joinDate)}`}
              actions={
                <Can perform="employees.manage">
                  <Button asChild variant="outline">
                    <Link to={`/hr/employees/${id}/edit`}>
                      <Pencil /> Edit
                    </Link>
                  </Button>
                  <StatusDialog employee={e} />
                </Can>
              }
            />
            {e.salary ? (
              <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <StatCard featured label="Monthly gross (fixed)" icon={<Banknote />} value={formatLkr(e.salary.basicCents + sumLines(e.salary.allowances))} hint={`Basic ${formatLkr(e.salary.basicCents)}`} />
                <StatCard label="Fixed deductions" icon={<Briefcase />} tone="warning" value={formatLkr(sumLines(e.salary.deductions))} hint={`${e.salary.deductions.length} item${e.salary.deductions.length === 1 ? '' : 's'}`} />
                <StatCard label="EPF / ETF" icon={<BadgeCheck />} tone={e.epfEligible ? 'success' : 'default'} value={e.epfEligible ? 'Covered' : 'Not covered'} hint={e.epfNumber ? `EPF no. ${e.epfNumber}` : 'No EPF number'} />
              </div>
            ) : null}
            <Tabs defaultValue="profile">
              <TabsList className="mb-3">
                <TabsTrigger value="profile">Profile</TabsTrigger>
                {e.salary ? <TabsTrigger value="pay">Pay & bank</TabsTrigger> : null}
                {canLeave ? <TabsTrigger value="leave">Leave</TabsTrigger> : null}
                {canPayroll ? <TabsTrigger value="payslips">Payslips</TabsTrigger> : null}
              </TabsList>
              <TabsContent value="profile">
                <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Personal</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <DetailList
                        items={[
                          { label: 'NIC', value: e.nic ?? '—' },
                          { label: 'Name with initials', value: e.nameWithInitials ?? '—' },
                          { label: 'Date of birth', value: formatDate(e.dateOfBirth) },
                          { label: 'Gender', value: e.gender ? humanize(e.gender) : '—' },
                          { label: 'Mobile', value: e.mobile },
                          { label: 'E-mail', value: e.email ?? '—' },
                          { label: 'Address', value: e.address || '—', full: true },
                        ]}
                      />
                    </CardContent>
                  </Card>
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Employment</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <DetailList
                        items={[
                          { label: 'Employment type', value: humanize(e.employmentType) },
                          { label: 'Department', value: e.department || '—' },
                          { label: 'Join date', value: formatDate(e.joinDate) },
                          { label: 'Confirmation date', value: formatDate(e.confirmationDate) },
                          { label: 'Sign-in account', value: linked ? `${linked.fullName} (${linked.email})` : 'Not linked' },
                          { label: 'Created by', value: e.createdBy?.fullName ?? '—' },
                          ...(e.exitDate ? [{ label: 'Exit date', value: formatDate(e.exitDate) }, { label: 'Exit reason', value: e.exitReason || '—' }] : []),
                        ]}
                      />
                    </CardContent>
                  </Card>
                </div>
              </TabsContent>
              {e.salary ? (
                <TabsContent value="pay">
                  <PayTab employee={e} />
                </TabsContent>
              ) : null}
              {canLeave ? (
                <TabsContent value="leave">
                  <EmployeeLeaveTab employee={e} />
                </TabsContent>
              ) : null}
              {canPayroll ? (
                <TabsContent value="payslips">
                  <EmployeePayslipsTab employeeId={id} />
                </TabsContent>
              ) : null}
            </Tabs>
          </>
        );
      }}
    </QueryState>
  );
}

function PayTab({ employee: e }: { employee: Employee }) {
  const s = e.salary!;
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Monthly pay</CardTitle>
        </CardHeader>
        <CardContent className="space-y-1.5 text-sm">
          <Row label="Basic salary" value={formatLkr(s.basicCents)} strong />
          {s.allowances.map((a) => (
            <Row key={a.name} label={`${a.name}${a.epfLiable ? ' · EPF-liable' : ''}`} value={formatLkr(a.amountCents)} />
          ))}
          {s.deductions.map((d) => (
            <Row key={d.name} label={`${d.name} (${d.kind === 'STAFF_LOAN' ? 'staff loan' : 'deduction'})`} value={`− ${formatLkr(d.amountCents)}`} />
          ))}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Salary bank account</CardTitle>
        </CardHeader>
        <CardContent>
          <DetailList
            items={[
              { label: 'Bank', value: e.bank?.bankName || '—' },
              { label: 'Branch', value: e.bank?.branchName || '—' },
              { label: 'Account number', value: e.bank?.accountNumber || '—' },
              { label: 'Account name', value: e.bank?.accountName || '—' },
            ]}
          />
        </CardContent>
      </Card>
    </div>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-dashed py-1.5 last:border-0">
      <span className={strong ? 'font-medium' : 'text-muted-foreground'}>{label}</span>
      <span className={`tabular ${strong ? 'font-semibold' : ''}`}>{value}</span>
    </div>
  );
}

function EmployeeLeaveTab({ employee }: { employee: Employee }) {
  const year = Number(businessToday().slice(0, 4));
  const balances = useQuery({ queryKey: ['hr', 'leave', 'balances', employee._id, year], queryFn: () => apiGet<LeaveBalance[]>(`/hr/employees/${employee._id}/leave-balances`, { year }) });
  const requests = useQuery({ queryKey: ['hr', 'leave', 'list', { employeeId: employee._id }], queryFn: () => apiList<LeaveRequest>('/hr/leave', { employeeId: employee._id, limit: 50 }) });
  const columns: Column<LeaveRequest>[] = [
    { key: 'no', header: 'Request', cell: (r) => <span className="font-medium">{r.requestNumber}</span> },
    { key: 'type', header: 'Type', cell: (r) => r.leaveTypeLabel },
    { key: 'dates', header: 'Dates', cell: (r) => `${formatDate(r.fromDate)}${r.toDate !== r.fromDate ? ` – ${formatDate(r.toDate)}` : ''}${r.halfDay ? ' (half day)' : ''}` },
    { key: 'days', header: 'Days', align: 'right', cell: (r) => r.days },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <div className="space-y-4">
      <QueryState query={balances}>
        {(rows) => (
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {rows.map((b) => (
              <StatCard key={b.leaveType} label={`${b.label} ${year}`} value={b.remaining === null ? formatDays(b.taken) : `${b.remaining} left`} hint={b.remaining === null ? 'taken (no fixed entitlement)' : `${b.taken} taken · ${b.pending} pending · ${b.entitlement} a year`} />
            ))}
          </div>
        )}
      </QueryState>
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-base">Leave requests</CardTitle>
          {employee.status === 'ACTIVE' ? (
            <Can perform="leave.manage">
              <LeaveRequestDialog employee={{ _id: employee._id, fullName: employee.fullName }} />
            </Can>
          ) : null}
        </CardHeader>
        <CardContent>
          <DataTable columns={columns} rows={requests.data?.items} rowKey={(r) => r._id} loading={requests.isPending} error={requests.error} empty={<EmptyState title="No leave requests" />} />
        </CardContent>
      </Card>
    </div>
  );
}

function EmployeePayslipsTab({ employeeId }: { employeeId: string }) {
  const query = useQuery({ queryKey: ['hr', 'payslips', 'employee', employeeId], queryFn: () => apiGet<Payslip[]>(`/hr/employees/${employeeId}/payslips`) });
  const columns: Column<Payslip>[] = [
    { key: 'period', header: 'Month', cell: (r) => <span className="font-medium">{monthName(r.year, r.month)}</span> },
    { key: 'gross', header: 'Gross (LKR)', align: 'right', cell: (r) => formatLkr(r.grossCents) },
    { key: 'ded', header: 'Deductions', align: 'right', cell: (r) => formatLkr(r.totalDeductionsCents), hideOnMobile: true },
    { key: 'net', header: 'Net pay', align: 'right', cell: (r) => <span className="font-semibold">{formatLkr(r.netCents)}</span> },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
  ];
  return (
    <Card>
      <CardContent>
        <DataTable columns={columns} rows={query.data} rowKey={(r) => r._id} loading={query.isPending} error={query.error} rowHref={(r) => `/hr/payslips/${r._id}`} empty={<EmptyState title="No payslips yet" description="Payslips appear here once a payroll run is approved." />} />
      </CardContent>
    </Card>
  );
}

function StatusDialog({ employee }: { employee: Employee }) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState('');
  const [exitDate, setExitDate] = useState('');
  const [reason, setReason] = useState('');
  const exiting = status === 'RESIGNED' || status === 'TERMINATED';
  const save = useMutation({
    mutationFn: () => apiPost(`/hr/employees/${employee._id}/status`, { status, ...(exiting ? { exitDate } : {}), ...(reason.trim() ? { reason: reason.trim() } : {}) }),
    onSuccess: () => {
      toast.success(`Status changed to ${humanize(status).toLowerCase()}`);
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ['hr'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const options = EMPLOYEE_STATUSES.filter((s) => s !== employee.status);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setStatus(options[0]);
          setExitDate(businessToday());
          setReason('');
          save.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" disabled={!user}>
          <UserCog /> Change status
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Change employment status</DialogTitle>
          <DialogDescription>
            {employee.fullName} is currently {humanize(employee.status).toLowerCase()}. Suspended staff are left out of payroll; leavers are paid up to their exit date.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Field label="New status">
            <NativeSelect value={status} onChange={(e) => setStatus(e.target.value)} options={options.map((s) => ({ value: s, label: s === 'ACTIVE' ? 'Active (reinstate)' : humanize(s) }))} />
          </Field>
          {exiting ? (
            <Field label="Exit date" required>
              <Input type="date" value={exitDate} min={employee.joinDate.slice(0, 10)} onChange={(e) => setExitDate(e.target.value)} />
            </Field>
          ) : null}
          <Field label={exiting ? 'Reason' : 'Note (optional)'}>
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
          </Field>
        </div>
        <DialogFooter>
          <Button variant={status === 'TERMINATED' ? 'destructive' : 'default'} disabled={!status || (exiting && !exitDate) || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Save status
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
