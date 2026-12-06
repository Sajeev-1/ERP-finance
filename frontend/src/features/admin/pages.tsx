import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, KeyRound, Loader2, LockOpen, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Textarea } from '@/components/ui/textarea';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailList } from '@/components/common/detail-list';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { PersonCell } from '@/components/common/initials-avatar';
import { Field } from '@/components/forms/field';
import { MoneyInput } from '@/components/forms/money-input';
import { NativeSelect, toOptions } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useAuth } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiDelete, apiGet, apiList, apiPatch, apiPost } from '@/lib/api/http';
import { formatDate, formatDateTime, formatLimit, humanize, UNLIMITED_CENTS } from '@/lib/format';
import { idOf } from '@/features/loans/api';
import { useAccessibleBranches, useReferenceData } from '@/features/shared/api';
import { useResettableState } from '@/hooks/use-dialog-state';

type Ref = { _id: string; code: string; name: string };

// ── Users ────────────────────────────────────────────────────────────────

interface AdminUser {
  _id: string;
  email: string;
  fullName: string;
  employeeCode?: string | null;
  phone?: string | null;
  designation?: string | null;
  roleIds: Array<Ref & { approvalLimitCents?: number }>;
  branchId: Ref;
  allowedBranchIds: Array<Ref | string>;
  status: 'ACTIVE' | 'INACTIVE';
  mustChangePassword: boolean;
  lockedUntil?: string | null;
  lastLoginAt?: string | null;
}
interface RoleRow {
  _id: string;
  code: string;
  name: string;
  description: string;
  permissions: string[];
  isSystem: boolean;
  approvalLimitCents: number;
  userCount?: number;
}

const useRoles = () => useQuery({ queryKey: ['roles'], queryFn: () => apiGet<RoleRow[]>('/roles') });

function UserDialog({ user }: { user?: AdminUser }) {
  const qc = useQueryClient();
  const roles = useRoles();
  const branches = useAccessibleBranches();
  const [open, setOpen] = useState(false);
  const [f, setF, resetForm] = useResettableState(() => ({
    email: user?.email ?? '',
    fullName: user?.fullName ?? '',
    employeeCode: user?.employeeCode ?? '',
    phone: user?.phone ?? '',
    designation: user?.designation ?? '',
    roleIds: user?.roleIds.map((r) => r._id) ?? [],
    branchId: user?.branchId._id ?? '',
    allowedBranchIds: user?.allowedBranchIds.map((b) => idOf(b)) ?? [],
  }));
  const [tempPassword, setTempPassword] = useState<string | null>(null);
  const save = useMutation({
    mutationFn: () => {
      const body = {
        fullName: f.fullName,
        // Emptied fields: null on edit (clears the stored value), omitted on create.
        employeeCode: f.employeeCode || (user ? null : undefined),
        phone: f.phone || (user ? null : undefined),
        designation: f.designation || (user ? null : undefined),
        roleIds: f.roleIds,
        branchId: f.branchId,
        allowedBranchIds: f.allowedBranchIds.filter((b) => b !== f.branchId),
      };
      return user ? apiPatch<AdminUser>(`/users/${user._id}`, body) : apiPost<AdminUser & { temporaryPassword?: string }>('/users', { email: f.email, ...body });
    },
    onSuccess: (res) => {
      toast.success(user ? 'User updated' : 'User created');
      void qc.invalidateQueries({ queryKey: ['users'] });
      const temp = (res as { temporaryPassword?: string }).temporaryPassword;
      if (temp) setTempPassword(temp);
      else setOpen(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = (list: 'roleIds' | 'allowedBranchIds', id: string, on: boolean) => setF({ ...f, [list]: on ? [...f[list], id] : f[list].filter((x) => x !== id) });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          resetForm();
          save.reset();
        }
        setOpen(o);
        if (!o) setTempPassword(null);
      }}
    >
      <DialogTrigger asChild>
        {user ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${user.fullName}`}>
            <Pencil />
          </Button>
        ) : (
          <Button>
            <Plus /> New user
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{user ? `Edit ${user.fullName}` : 'New user'}</DialogTitle>
        </DialogHeader>
        {tempPassword ? (
          <TempPasswordNotice password={tempPassword} onDone={() => setOpen(false)} />
        ) : (
          <>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="E-mail" required>
                <Input type="email" value={f.email} disabled={!!user} onChange={(e) => setF({ ...f, email: e.target.value })} />
              </Field>
              <Field label="Full name" required>
                <Input value={f.fullName} onChange={(e) => setF({ ...f, fullName: e.target.value })} />
              </Field>
              <Field label="Employee code">
                <Input value={f.employeeCode} onChange={(e) => setF({ ...f, employeeCode: e.target.value })} />
              </Field>
              <Field label="Designation">
                <Input value={f.designation} onChange={(e) => setF({ ...f, designation: e.target.value })} />
              </Field>
              <Field label="Phone">
                <Input inputMode="tel" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
              </Field>
              <Field label="Home branch" required>
                <NativeSelect value={f.branchId} placeholder="Select…" onChange={(e) => setF({ ...f, branchId: e.target.value })} options={(branches.data ?? []).map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` }))} />
              </Field>
            </div>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Roles</legend>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {(roles.data ?? []).map((r) => (
                  <Label key={r._id} className="flex items-start gap-2 rounded-md border p-2 text-sm font-normal">
                    <Checkbox checked={f.roleIds.includes(r._id)} onCheckedChange={(v) => toggle('roleIds', r._id, v === true)} />
                    <span>
                      {r.name}
                      {r.approvalLimitCents > 0 && <span className="block text-xs text-muted-foreground">Approves up to {formatLimit(r.approvalLimitCents)}</span>}
                    </span>
                  </Label>
                ))}
              </div>
            </fieldset>
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">Additional branches</legend>
              <p className="text-xs text-muted-foreground">Users see data from their home branch plus these. Roles with “all branches” see everything.</p>
              <div className="flex flex-wrap gap-3">
                {(branches.data ?? [])
                  .filter((b) => b._id !== f.branchId)
                  .map((b) => (
                    <Label key={b._id} className="flex items-center gap-2 text-sm font-normal">
                      <Checkbox checked={f.allowedBranchIds.includes(b._id)} onCheckedChange={(v) => toggle('allowedBranchIds', b._id, v === true)} /> {b.code}
                    </Label>
                  ))}
              </div>
            </fieldset>
            <DialogFooter>
              <Button disabled={save.isPending || !f.fullName.trim() || !f.email || !f.branchId || !f.roleIds.length} onClick={() => save.mutate()}>
                {save.isPending && <Loader2 className="animate-spin" />} Save
              </Button>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function TempPasswordNotice({ password, onDone }: { password: string; onDone: () => void }) {
  return (
    <div className="space-y-3">
      <Alert>
        <KeyRound />
        <AlertTitle>Temporary password</AlertTitle>
        <AlertDescription>Give it to the user through a secure channel. It is shown only once, and they must change it at first sign-in.</AlertDescription>
      </Alert>
      <div className="flex gap-2">
        <Input readOnly value={password} className="font-mono" aria-label="Temporary password" onFocus={(e) => e.target.select()} />
        <Button
          variant="outline"
          size="icon"
          aria-label="Copy"
          onClick={() =>
            void navigator.clipboard.writeText(password).then(
              () => toast.success('Copied'),
              () => toast.error('Copy failed: select and copy it manually'),
            )
          }
        >
          <Copy />
        </Button>
      </div>
      <DialogFooter>
        <Button onClick={onDone}>Done</Button>
      </DialogFooter>
    </div>
  );
}

function ResetPasswordDialog({ user }: { user: AdminUser }) {
  const [open, setOpen] = useState(false);
  const [temp, setTemp] = useState<string | null>(null);
  const reset = useMutation({
    mutationFn: () => apiPost<{ temporaryPassword: string }>(`/users/${user._id}/reset-password`),
    onSuccess: (r) => setTemp(r.temporaryPassword),
    onError: (e) => toast.error(errorMessage(e)),
  });
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setTemp(null);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Reset password for ${user.fullName}`}>
          <KeyRound />
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reset password · {user.fullName}</DialogTitle>
          <DialogDescription>Signs the user out everywhere and issues a one-time temporary password.</DialogDescription>
        </DialogHeader>
        {temp ? (
          <TempPasswordNotice password={temp} onDone={() => setOpen(false)} />
        ) : (
          <DialogFooter>
            <Button variant="destructive" disabled={reset.isPending} onClick={() => reset.mutate()}>
              {reset.isPending && <Loader2 className="animate-spin" />} Reset password
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

export function UsersPage() {
  const qc = useQueryClient();
  const { user: me } = useAuth();
  const { values, set } = useListParams();
  const roles = useRoles();
  const query = useQuery({ queryKey: ['users', 'list', values], queryFn: () => apiList<AdminUser>('/users', values) });
  const act = async (path: string, body: object, done: string) => {
    try {
      await apiPost(path, body);
      toast.success(done);
      void qc.invalidateQueries({ queryKey: ['users'] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const columns: Column<AdminUser>[] = [
    {
      key: 'name',
      header: 'User',
      cell: (r) => <PersonCell name={r.fullName} sub={r.email} />,
    },
    { key: 'roles', header: 'Roles', cell: (r) => r.roleIds.map((x) => x.name).join(', ') },
    { key: 'branch', header: 'Branch', cell: (r) => r.branchId?.code, hideOnMobile: true },
    { key: 'last', header: 'Last sign-in', cell: (r) => (r.lastLoginAt ? formatDateTime(r.lastLoginAt) : 'Never'), hideOnMobile: true },
    {
      key: 'status',
      header: 'Status',
      cell: (r) => (
        <span className="flex flex-wrap gap-1">
          <StatusBadge status={r.status} />
          {r.lockedUntil && Date.parse(r.lockedUntil) > Date.now() && <StatusBadge status="LOCKED" label="Locked" tone="danger" />}
          {r.mustChangePassword && <StatusBadge status="PENDING" label="Must change password" tone="warning" />}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      cell: (r) => (
        <Can perform="users.manage">
          <span className="flex justify-end whitespace-nowrap">
            <UserDialog user={r} />
            {r._id !== me?.id && <ResetPasswordDialog user={r} />}
            {r.lockedUntil && Date.parse(r.lockedUntil) > Date.now() && (
              <Button variant="ghost" size="icon-sm" aria-label="Unlock" onClick={() => void act(`/users/${r._id}/unlock`, {}, 'Account unlocked')}>
                <LockOpen />
              </Button>
            )}
            {r._id !== me?.id && (
              <ConfirmDialog
                title={r.status === 'ACTIVE' ? `Deactivate ${r.fullName}?` : `Reactivate ${r.fullName}?`}
                description={r.status === 'ACTIVE' ? 'They are signed out immediately and cannot sign in.' : undefined}
                destructive={r.status === 'ACTIVE'}
                confirmLabel={r.status === 'ACTIVE' ? 'Deactivate' : 'Reactivate'}
                onConfirm={() => act(`/users/${r._id}/status`, { status: r.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE' }, 'Status updated')}
                trigger={<Button variant="ghost" size="sm">{r.status === 'ACTIVE' ? 'Deactivate' : 'Activate'}</Button>}
              />
            )}
          </span>
        </Can>
      ),
    },
  ];
  return (
    <>
      <PageHeader title="Users" description="Staff accounts, roles and branch access" actions={<Can perform="users.manage"><UserDialog /></Can>} />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Name or e-mail">
        <NativeSelect className="sm:w-48" value={values.roleId ?? ''} placeholder="All roles" onChange={(e) => set({ roleId: e.target.value })} options={(roles.data ?? []).map((r) => ({ value: r._id, label: r.name }))} />
        <NativeSelect className="sm:w-36" value={values.status ?? ''} placeholder="Any status" onChange={(e) => set({ status: e.target.value })} options={toOptions(['ACTIVE', 'INACTIVE'], humanize)} />
      </TableToolbar>
      <DataTable columns={columns} rows={query.data?.items} rowKey={(r) => r._id} loading={query.isPending} error={query.error} onRetry={() => void query.refetch()} meta={query.data?.meta} onPageChange={(page) => set({ page }, false)} />
    </>
  );
}

// ── Roles ────────────────────────────────────────────────────────────────

interface PermissionGroup {
  module: string;
  permissions: Array<{ key: string; description: string }>;
}

function RoleDialog({ role }: { role?: RoleRow }) {
  const qc = useQueryClient();
  const catalogue = useQuery({ queryKey: ['permissions'], queryFn: () => apiGet<PermissionGroup[]>('/permissions'), staleTime: Infinity });
  const [open, setOpen] = useState(false);
  const [f, setF, resetForm] = useResettableState(() => ({ code: role?.code ?? '', name: role?.name ?? '', description: role?.description ?? '', permissions: role?.permissions ?? [], approvalLimitCents: role?.approvalLimitCents ?? 0 }));
  const save = useMutation({
    mutationFn: () => {
      const body = { name: f.name, description: f.description, permissions: f.permissions, approvalLimitCents: f.approvalLimitCents };
      return role ? apiPatch(`/roles/${role._id}`, body) : apiPost('/roles', { code: f.code, ...body });
    },
    onSuccess: () => {
      toast.success(role ? 'Role updated. Affected users get the change on their next token refresh.' : 'Role created');
      void qc.invalidateQueries({ queryKey: ['roles'] });
      setOpen(false);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const toggle = (key: string, on: boolean) => setF({ ...f, permissions: on ? [...f.permissions, key] : f.permissions.filter((p) => p !== key) });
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
        {role ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${role.name}`}>
            <Pencil />
          </Button>
        ) : (
          <Button>
            <Plus /> New role
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{role ? `Edit role · ${role.name}` : 'New role'}</DialogTitle>
          {role?.isSystem && <DialogDescription>System role: the code cannot change, but you can adjust its permissions.</DialogDescription>}
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Code" required hint="UPPER_SNAKE_CASE">
            <Input value={f.code} disabled={!!role} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9_]/g, '_') })} />
          </Field>
          <Field label="Name" required>
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
          <Field label="Loan approval limit" hint="0 = cannot approve loans">
            <div className="space-y-1.5">
              <MoneyInput disabled={f.approvalLimitCents >= UNLIMITED_CENTS} value={f.approvalLimitCents >= UNLIMITED_CENTS ? null : f.approvalLimitCents} placeholder={f.approvalLimitCents >= UNLIMITED_CENTS ? 'Unlimited' : undefined} onChange={(v) => setF({ ...f, approvalLimitCents: v ?? 0 })} />
              <Label className="flex items-center gap-2 text-xs font-normal">
                <Checkbox checked={f.approvalLimitCents >= UNLIMITED_CENTS} onCheckedChange={(v) => setF({ ...f, approvalLimitCents: v === true ? UNLIMITED_CENTS : 0 })} /> Unlimited
              </Label>
            </div>
          </Field>
          <Field label="Description" className="sm:col-span-3">
            <Textarea rows={2} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} />
          </Field>
        </div>
        <QueryState query={catalogue}>
          {(groups) => (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {groups.map((g) => {
                const all = g.permissions.every((p) => f.permissions.includes(p.key));
                return (
                  <fieldset key={g.module} className="rounded-lg border p-3">
                    <legend className="px-1 text-sm font-medium">
                      <Label className="flex items-center gap-2">
                        <Checkbox
                          checked={all}
                          onCheckedChange={(v) => {
                            const keys = g.permissions.map((p) => p.key);
                            setF({ ...f, permissions: v === true ? [...new Set([...f.permissions, ...keys])] : f.permissions.filter((p) => !keys.includes(p)) });
                          }}
                        />
                        {humanize(g.module)}
                      </Label>
                    </legend>
                    <div className="space-y-1.5">
                      {g.permissions.map((p) => (
                        <Label key={p.key} className="flex items-start gap-2 text-sm font-normal">
                          <Checkbox checked={f.permissions.includes(p.key)} onCheckedChange={(v) => toggle(p.key, v === true)} />
                          <span>
                            {p.description}
                            <span className="block font-mono text-[11px] text-muted-foreground">{p.key}</span>
                          </span>
                        </Label>
                      ))}
                    </div>
                  </fieldset>
                );
              })}
            </div>
          )}
        </QueryState>
        <DialogFooter>
          <Button disabled={save.isPending || !f.name.trim() || !/^[A-Z][A-Z0-9_]+$/.test(f.code)} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function RolesPage() {
  const qc = useQueryClient();
  const query = useRoles();
  const columns: Column<RoleRow>[] = [
    {
      key: 'name',
      header: 'Role',
      cell: (r) => (
        <span>
          <span className="font-medium">{r.name}</span> {r.isSystem && <StatusBadge status="SYSTEM" label="System" tone="neutral" />}
          <span className="block font-mono text-xs text-muted-foreground">{r.code}</span>
        </span>
      ),
    },
    { key: 'desc', header: 'Description', cell: (r) => <span className="line-clamp-2 text-sm text-muted-foreground">{r.description}</span>, hideOnMobile: true },
    { key: 'perms', header: 'Permissions', align: 'right', cell: (r) => r.permissions.length },
    { key: 'limit', header: 'Approval limit', align: 'right', cell: (r) => formatLimit(r.approvalLimitCents), hideOnMobile: true },
    { key: 'users', header: 'Users', align: 'right', cell: (r) => r.userCount ?? 0 },
    {
      key: 'actions',
      header: '',
      cell: (r) => (
        <Can perform="roles.manage">
          <span className="flex justify-end">
            <RoleDialog role={r} />
            {!r.isSystem && !r.userCount && (
              <ConfirmDialog
                title={`Delete role ${r.name}?`}
                destructive
                confirmLabel="Delete"
                onConfirm={async () => {
                  try {
                    await apiDelete(`/roles/${r._id}`);
                    toast.success('Role deleted');
                    void qc.invalidateQueries({ queryKey: ['roles'] });
                  } catch (e) {
                    toast.error(errorMessage(e));
                  }
                }}
                trigger={
                  <Button variant="ghost" size="icon-sm" aria-label={`Delete ${r.name}`}>
                    <Trash2 />
                  </Button>
                }
              />
            )}
          </span>
        </Can>
      ),
    },
  ];
  return (
    <>
      <PageHeader title="Roles & permissions" description="What each role can see and do. The server enforces every permission." actions={<Can perform="roles.manage"><RoleDialog /></Can>} />
      <DataTable columns={columns} rows={query.data} rowKey={(r) => r._id} loading={query.isPending} error={query.error} onRetry={() => void query.refetch()} />
    </>
  );
}

// ── Branches ─────────────────────────────────────────────────────────────

interface BranchRow {
  _id: string;
  code: string;
  name: string;
  address?: { line1?: string; line2?: string; city?: string; district?: string; province?: string; postalCode?: string } | null;
  phone?: string;
  email?: string;
  isHeadOffice: boolean;
  openedOn?: string | null;
  status: 'ACTIVE' | 'INACTIVE';
}

function BranchDialog({ branch }: { branch?: BranchRow }) {
  const qc = useQueryClient();
  const ref = useReferenceData();
  const [open, setOpen] = useState(false);
  const a = branch?.address ?? {};
  const [f, setF, resetForm] = useResettableState(() => ({
    code: branch?.code ?? '',
    name: branch?.name ?? '',
    phone: branch?.phone ?? '',
    email: branch?.email ?? '',
    isHeadOffice: branch?.isHeadOffice ?? false,
    openedOn: branch?.openedOn?.slice(0, 10) ?? '',
    status: branch?.status ?? 'ACTIVE',
    line1: a.line1 ?? '',
    line2: a.line2 ?? '',
    city: a.city ?? '',
    district: a.district ?? '',
    postalCode: a.postalCode ?? '',
  }));
  const province = Object.entries(ref.data?.provinces ?? {}).find(([, ds]) => ds.includes(f.district))?.[0] ?? '';
  const save = useMutation({
    mutationFn: () => {
      const address = f.line1 && f.city && f.district ? { line1: f.line1, ...(f.line2 ? { line2: f.line2 } : {}), city: f.city, district: f.district, province, ...(f.postalCode ? { postalCode: f.postalCode } : {}) } : undefined;
      // Emptied fields: null on edit (clears the stored value), omitted on create.
      const empty = branch ? null : undefined;
      const body = { name: f.name, phone: f.phone || empty, email: f.email || empty, isHeadOffice: f.isHeadOffice, openedOn: f.openedOn || empty, address };
      return branch ? apiPatch(`/branches/${branch._id}`, { ...body, status: f.status }) : apiPost('/branches', { code: f.code, ...body });
    },
    onSuccess: () => {
      toast.success(branch ? 'Branch updated' : 'Branch created');
      void qc.invalidateQueries({ queryKey: ['branches'] });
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
        {branch ? (
          <Button variant="ghost" size="icon-sm" aria-label={`Edit ${branch.name}`}>
            <Pencil />
          </Button>
        ) : (
          <Button>
            <Plus /> New branch
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{branch ? `Edit ${branch.code}` : 'New branch'}</DialogTitle>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <Field label="Code" required hint="2–6 letters, used in document numbers">
            <Input value={f.code} disabled={!!branch} maxLength={6} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase() })} />
          </Field>
          <Field label="Name" required className="sm:col-span-2">
            <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
          </Field>
          <Field label="Phone">
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />
          </Field>
          <Field label="E-mail">
            <Input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />
          </Field>
          <Field label="Opened on">
            <Input type="date" value={f.openedOn} onChange={(e) => setF({ ...f, openedOn: e.target.value })} />
          </Field>
          <Field label="Address line 1" className="sm:col-span-2">
            <Input value={f.line1} onChange={(e) => setF({ ...f, line1: e.target.value })} />
          </Field>
          <Field label="Address line 2">
            <Input value={f.line2} onChange={(e) => setF({ ...f, line2: e.target.value })} />
          </Field>
          <Field label="City">
            <Input value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} />
          </Field>
          <Field label="District" hint={province ? `${province} province` : undefined}>
            <NativeSelect value={f.district} placeholder="Select…" onChange={(e) => setF({ ...f, district: e.target.value })} options={toOptions((ref.data?.districts ?? []).slice().sort())} />
          </Field>
          <Field label="Postal code">
            <Input value={f.postalCode} maxLength={5} onChange={(e) => setF({ ...f, postalCode: e.target.value })} />
          </Field>
          <div className="flex flex-wrap gap-4 sm:col-span-3">
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox checked={f.isHeadOffice} onCheckedChange={(v) => setF({ ...f, isHeadOffice: v === true })} /> Head office
            </Label>
            {branch && (
              <Label className="flex items-center gap-2 font-normal">
                <Checkbox checked={f.status === 'ACTIVE'} onCheckedChange={(v) => setF({ ...f, status: v === true ? 'ACTIVE' : 'INACTIVE' })} /> Active
              </Label>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button disabled={save.isPending || !f.name.trim() || !/^[A-Z]{2,6}$/.test(f.code)} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function BranchesPage() {
  const { values, set } = useListParams();
  const query = useQuery({ queryKey: ['branches', 'list', values], queryFn: () => apiList<BranchRow>('/branches', values) });
  const columns: Column<BranchRow>[] = [
    { key: 'code', header: 'Code', cell: (r) => <span className="font-mono font-medium">{r.code}</span> },
    { key: 'name', header: 'Name', cell: (r) => <span>{r.name} {r.isHeadOffice && <StatusBadge status="HQ" label="Head office" tone="primary" />}</span> },
    { key: 'city', header: 'Location', cell: (r) => [r.address?.city, r.address?.district].filter(Boolean).join(', ') || '—', hideOnMobile: true },
    { key: 'phone', header: 'Phone', cell: (r) => r.phone || '—', hideOnMobile: true },
    { key: 'opened', header: 'Opened', cell: (r) => formatDate(r.openedOn), hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
    { key: 'edit', header: '', cell: (r) => <Can perform="branches.manage"><BranchDialog branch={r} /></Can> },
  ];
  return (
    <>
      <PageHeader title="Branches" actions={<Can perform="branches.manage"><BranchDialog /></Can>} />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Code or name" />
      <DataTable columns={columns} rows={query.data?.items} rowKey={(r) => r._id} loading={query.isPending} error={query.error} onRetry={() => void query.refetch()} meta={query.data?.meta} onPageChange={(page) => set({ page }, false)} />
    </>
  );
}

// ── Audit log ────────────────────────────────────────────────────────────

interface AuditEntry {
  _id: string;
  action: string;
  entity?: string;
  entityId?: string;
  userName?: string;
  userEmail?: string;
  outcome: 'SUCCESS' | 'FAILURE';
  method?: string;
  path?: string;
  statusCode?: number;
  ip?: string;
  userAgent?: string;
  requestId?: string;
  durationMs?: number;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
  createdAt: string;
}

function Json({ value }: { value: unknown }) {
  if (value === undefined || value === null) return <span className="text-muted-foreground">—</span>;
  return <pre className="max-h-64 overflow-auto rounded-md bg-muted p-2 text-xs">{JSON.stringify(value, null, 2)}</pre>;
}

export function AuditPage() {
  const { values, set } = useListParams();
  const [selected, setSelected] = useState<AuditEntry | null>(null);
  const query = useQuery({ queryKey: ['audit', values], queryFn: () => apiList<AuditEntry>('/audit-logs', values) });
  const columns: Column<AuditEntry>[] = [
    { key: 'when', header: 'When', sortKey: 'createdAt', cell: (r) => <span className="whitespace-nowrap">{formatDateTime(r.createdAt)}</span> },
    { key: 'user', header: 'User', sortKey: 'userName', cell: (r) => r.userName ?? <span className="text-muted-foreground">anonymous</span> },
    { key: 'action', header: 'Action', sortKey: 'action', cell: (r) => <span className="font-mono text-xs">{r.action}</span> },
    { key: 'entity', header: 'Entity', cell: (r) => (r.entity ? `${r.entity}${r.entityId ? ` · ${r.entityId.slice(-6)}` : ''}` : '—'), hideOnMobile: true },
    { key: 'ip', header: 'IP', cell: (r) => r.ip ?? '—', hideOnMobile: true },
    { key: 'outcome', header: 'Outcome', cell: (r) => <StatusBadge status={r.outcome} tone={r.outcome === 'SUCCESS' ? 'success' : 'danger'} /> },
  ];
  return (
    <>
      <PageHeader title="Audit log" description="Append-only record of sign-ins, changes and approvals. Sensitive values are redacted." />
      <TableToolbar search={values.search} onSearch={(search) => set({ search })} placeholder="Action, user or entity">
        <Input aria-label="Entity" placeholder="Entity (e.g. customers)" className="sm:w-48" value={values.entity ?? ''} onChange={(e) => set({ entity: e.target.value })} />
        <NativeSelect className="sm:w-36" value={values.outcome ?? ''} placeholder="Any outcome" onChange={(e) => set({ outcome: e.target.value })} options={toOptions(['SUCCESS', 'FAILURE'], humanize)} />
        <Input type="date" aria-label="From" className="sm:w-40" value={values.from ?? ''} onChange={(e) => set({ from: e.target.value })} />
        <Input type="date" aria-label="To" className="sm:w-40" value={values.to ?? ''} onChange={(e) => set({ to: e.target.value })} />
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
        sort={values.sort}
        onSortChange={(sort) => set({ sort })}
        onRowClick={setSelected}
        dense
      />
      <Sheet open={!!selected} onOpenChange={(o) => !o && setSelected(null)}>
        <SheetContent className="w-full overflow-y-auto sm:max-w-xl">
          <SheetHeader>
            <SheetTitle className="font-mono">{selected?.action}</SheetTitle>
          </SheetHeader>
          {selected && (
            <div className="space-y-4 px-4 pb-6">
              <DetailList
                items={[
                  { label: 'When', value: formatDateTime(selected.createdAt) },
                  { label: 'Outcome', value: <StatusBadge status={selected.outcome} tone={selected.outcome === 'SUCCESS' ? 'success' : 'danger'} /> },
                  { label: 'User', value: selected.userName ? `${selected.userName} (${selected.userEmail ?? ''})` : '—', full: true },
                  { label: 'Entity', value: selected.entity ?? '—' },
                  { label: 'Entity ID', value: <span className="font-mono text-xs break-all">{selected.entityId ?? '—'}</span> },
                  { label: 'Request', value: selected.method ? `${selected.method} ${selected.path} → ${selected.statusCode}` : '—', full: true },
                  { label: 'IP', value: selected.ip ?? '—' },
                  { label: 'Duration', value: selected.durationMs != null ? `${selected.durationMs} ms` : '—' },
                  { label: 'Request ID', value: <span className="font-mono text-xs break-all">{selected.requestId ?? '—'}</span>, full: true },
                  { label: 'User agent', value: <span className="text-xs break-all">{selected.userAgent ?? '—'}</span>, full: true },
                ]}
              />
              <div>
                <p className="mb-1 text-sm font-medium">Before</p>
                <Json value={selected.before} />
              </div>
              <div>
                <p className="mb-1 text-sm font-medium">After</p>
                <Json value={selected.after} />
              </div>
              <div>
                <p className="mb-1 text-sm font-medium">Details</p>
                <Json value={selected.metadata} />
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
