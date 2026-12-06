import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck2, CalendarClock, CalendarPlus, CalendarX2, Check, Loader2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { BranchFilter } from '@/components/common/branch-filter';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { PersonCell } from '@/components/common/initials-avatar';
import { PageHeader } from '@/components/common/page-header';
import { Can } from '@/components/common/permission-gate';
import { StatCard } from '@/components/common/stat-card';
import { EmptyState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { Field } from '@/components/forms/field';
import { NativeSelect } from '@/components/forms/native-select';
import { DataTable, type Column } from '@/components/tables/data-table';
import { TableToolbar } from '@/components/tables/table-toolbar';
import { useAuth, useCan } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiList, apiPost } from '@/lib/api/http';
import { businessToday, formatDate, humanize } from '@/lib/format';
import { cn } from '@/lib/utils';
import { countLeaveDays, formatDays, LEAVE_STATUSES, useEmployeeLookup, useLeaveCalendar, type LeaveBalance, type LeaveRequest } from './api';

export const leaveDates = (r: Pick<LeaveRequest, 'fromDate' | 'toDate' | 'halfDay'>) =>
  `${formatDate(r.fromDate)}${r.toDate.slice(0, 10) !== r.fromDate.slice(0, 10) ? ` – ${formatDate(r.toDate)}` : ''}${r.halfDay ? ' · half day' : ''}`;

const employeeOf = (r: LeaveRequest) => (typeof r.employeeId === 'object' ? r.employeeId : null);

// ── New request dialog (HR on behalf of an employee, or self-service) ────

/**
 * With `employee` (or none, letting HR pick) it posts to /hr/leave; with `self` it posts to /me/hr/leave.
 * Balances, when known, are shown beside the leave type so the requester sees what is left.
 */
export function LeaveRequestDialog({ employee, self, balances, trigger }: { employee?: { _id: string; fullName: string }; self?: boolean; balances?: LeaveBalance[]; trigger?: React.ReactNode }) {
  const qc = useQueryClient();
  const cal = useLeaveCalendar();
  const canPick = !self && !employee;
  const [open, setOpen] = useState(false);
  const lookup = useEmployeeLookup(undefined, canPick && open);
  const blank = () => ({ employeeId: employee?._id ?? '', leaveType: '', fromDate: businessToday(), toDate: businessToday(), halfDay: false, reason: '' });
  const [f, setF] = useState(blank);
  const types = cal.data?.leaveTypes ?? [];
  const leaveType = f.leaveType || types[0]?.code || '';
  const days = countLeaveDays(f.fromDate, f.toDate, f.halfDay, cal.data);
  const balance = balances?.find((b) => b.leaveType === leaveType);
  const over = balance && balance.remaining !== null && days !== null && days > balance.remaining;
  const save = useMutation({
    mutationFn: () => {
      const body = { leaveType, fromDate: f.fromDate, toDate: f.halfDay ? f.fromDate : f.toDate, halfDay: f.halfDay, ...(f.reason.trim() ? { reason: f.reason.trim() } : {}) };
      return self ? apiPost<LeaveRequest>('/me/hr/leave', body) : apiPost<LeaveRequest>('/hr/leave', { ...body, employeeId: f.employeeId });
    },
    onSuccess: (r) => {
      toast.success(`Leave request ${r.requestNumber} submitted for approval`);
      setOpen(false);
      void qc.invalidateQueries({ queryKey: ['hr'] });
      void qc.invalidateQueries({ queryKey: ['me', 'hr'] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const invalid = !leaveType || days === null || days <= 0 || (canPick && !f.employeeId);
  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (o) {
          setF(blank());
          save.reset();
        }
        setOpen(o);
      }}
    >
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size={self ? 'default' : 'sm'}>
            <CalendarPlus /> {self ? 'Request leave' : 'New leave request'}
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{self ? 'Request leave' : 'New leave request'}</DialogTitle>
          <DialogDescription>{employee ? `For ${employee.fullName}. ` : ''}Weekly off days and public holidays are not counted. Someone other than the person entering it approves the request.</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {canPick ? (
            <Field label="Employee" required className="sm:col-span-2">
              <NativeSelect value={f.employeeId} placeholder="Choose an employee" onChange={(e) => setF({ ...f, employeeId: e.target.value })} options={(lookup.data ?? []).map((e) => ({ value: e._id, label: `${e.fullName} · ${e.employeeNumber}` }))} />
            </Field>
          ) : null}
          <Field label="Leave type" required className="sm:col-span-2" hint={balance ? (balance.remaining === null ? `${formatDays(balance.taken)} taken this year` : `${balance.remaining} of ${balance.entitlement} days left (${balance.pending} pending)`) : undefined}>
            <NativeSelect value={leaveType} onChange={(e) => setF({ ...f, leaveType: e.target.value })} options={types.map((t) => ({ value: t.code, label: `${t.label}${t.paid ? '' : ' (unpaid)'}` }))} />
          </Field>
          <Field label="From" required>
            <Input type="date" value={f.fromDate} onChange={(e) => setF({ ...f, fromDate: e.target.value, toDate: f.toDate < e.target.value ? e.target.value : f.toDate })} />
          </Field>
          <Field label="To" required>
            <Input type="date" value={f.halfDay ? f.fromDate : f.toDate} min={f.fromDate} disabled={f.halfDay} onChange={(e) => setF({ ...f, toDate: e.target.value })} />
          </Field>
          <Label className="flex items-center gap-2 font-normal sm:col-span-2">
            <Checkbox checked={f.halfDay} onCheckedChange={(v) => setF({ ...f, halfDay: v === true, toDate: f.fromDate })} /> Half day
          </Label>
          <Field label="Reason" className="sm:col-span-2">
            <Textarea rows={2} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} />
          </Field>
        </div>
        <div className={cn('rounded-xl border px-4 py-3 text-sm', over ? 'border-destructive/40 bg-destructive/5 text-destructive' : 'bg-muted/40')}>
          {days === null ? 'Choose a valid date range (a half day must be a single working day).' : days === 0 ? 'No working days in this range.' : over ? `${formatDays(days)} requested — more than the ${balance!.remaining} days left.` : `${formatDays(days)} of leave`}
        </div>
        <DialogFooter>
          <Button disabled={invalid || save.isPending} onClick={() => save.mutate()}>
            {save.isPending && <Loader2 className="animate-spin" />} Submit request
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Leave requests (HR / approvers) ──────────────────────────────────────

export function LeavePage() {
  const { values, set } = useListParams({ status: 'PENDING' });
  const { user } = useAuth();
  const qc = useQueryClient();
  const canApprove = useCan('leave.approve');
  const query = useQuery({ queryKey: ['hr', 'leave', 'list', values], queryFn: () => apiList<LeaveRequest>('/hr/leave', values) });
  const pending = useQuery({ queryKey: ['hr', 'leave', 'pending-count'], queryFn: () => apiGet<{ count: number }>('/hr/leave/pending-count') });
  const cal = useLeaveCalendar();
  const today = businessToday();
  const onLeaveToday = useQuery({ queryKey: ['hr', 'leave', 'list', 'today'], queryFn: () => apiList<LeaveRequest>('/hr/leave', { status: 'APPROVED', from: today, to: today, limit: 100 }) });
  const upcoming = cal.data?.holidays.filter((h) => h.date >= today).slice(0, 1)[0];

  const act = async (path: string, note: string, done: string) => {
    try {
      await apiPost(path, note ? { note } : {});
      toast.success(done);
      void qc.invalidateQueries({ queryKey: ['hr'] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };

  const columns: Column<LeaveRequest>[] = [
    { key: 'no', header: 'Request', sortKey: 'createdAt', cell: (r) => <span className="font-medium">{r.requestNumber}</span>, hideOnMobile: true },
    { key: 'emp', header: 'Employee', cell: (r) => <PersonCell name={employeeOf(r)?.fullName ?? '—'} sub={employeeOf(r)?.designation} /> },
    { key: 'type', header: 'Type', cell: (r) => <span className={cn(!r.paid && 'text-amber-700 dark:text-amber-300')}>{r.leaveTypeLabel}</span> },
    { key: 'dates', header: 'Dates', sortKey: 'fromDate', cell: (r) => leaveDates(r) },
    { key: 'days', header: 'Days', align: 'right', cell: (r) => r.days },
    { key: 'by', header: 'Entered by', cell: (r) => (typeof r.createdBy === 'object' && r.createdBy ? r.createdBy.fullName : '—'), hideOnMobile: true },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: (r) => {
        const own = typeof r.createdBy === 'object' && r.createdBy?._id === user?.id;
        if (r.status !== 'PENDING' && r.status !== 'APPROVED') return null;
        return (
          <div className="flex justify-end gap-1" onClick={(e) => e.stopPropagation()}>
            {r.status === 'PENDING' && canApprove && !own ? (
              <>
                <ConfirmDialog title={`Approve ${r.requestNumber}?`} description={`${employeeOf(r)?.fullName} · ${r.leaveTypeLabel} · ${leaveDates(r)} (${formatDays(r.days)})`} reason="optional" confirmLabel="Approve" onConfirm={(note) => act(`/hr/leave/${r._id}/approve`, note, 'Leave approved')} trigger={<Button size="icon-sm" variant="outline" aria-label={`Approve ${r.requestNumber}`} className="text-emerald-600"><Check /></Button>} />
                <ConfirmDialog title={`Reject ${r.requestNumber}?`} reason="required" destructive confirmLabel="Reject" onConfirm={(note) => act(`/hr/leave/${r._id}/reject`, note, 'Leave rejected')} trigger={<Button size="icon-sm" variant="outline" aria-label={`Reject ${r.requestNumber}`} className="text-destructive"><X /></Button>} />
              </>
            ) : null}
            <ConfirmDialog title={`Cancel ${r.requestNumber}?`} description={r.status === 'APPROVED' ? 'The days return to the balance. Leave in a month whose payroll is posted cannot be cancelled.' : undefined} destructive confirmLabel="Cancel request" onConfirm={() => act(`/hr/leave/${r._id}/cancel`, '', 'Leave cancelled')} trigger={<Button size="xs" variant="ghost">Cancel</Button>} />
          </div>
        );
      },
    },
  ];

  return (
    <>
      <PageHeader eyebrow="HR & Payroll" title="Leave" description="Requests, approvals and who is away" actions={<Can perform="leave.manage"><LeaveRequestDialog /></Can>} />
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatCard featured label="Awaiting decision" icon={<CalendarClock />} value={pending.data?.count ?? '—'} hint={canApprove ? 'You cannot decide on requests you entered' : 'Approvers are notified'} />
        <StatCard label="Away today" icon={<CalendarX2 />} value={onLeaveToday.data?.meta.total ?? '—'} hint={(onLeaveToday.data?.items ?? []).map((r) => employeeOf(r)?.fullName).slice(0, 3).join(', ') || 'Everyone is in'} />
        <StatCard label="Next holiday" icon={<CalendarCheck2 />} tone="success" value={upcoming ? formatDate(upcoming.date) : '—'} hint={upcoming?.name ?? 'Add public holidays in Settings → HR & payroll'} />
      </div>
      <div className="mb-3 flex flex-wrap gap-2">
        {LEAVE_STATUSES.map((s) => (
          <button key={s} type="button" onClick={() => set({ status: values.status === s ? '' : s })} className={cn('rounded-full border px-3 py-1 text-xs', values.status === s ? 'border-primary bg-primary text-primary-foreground' : 'hover:bg-muted')}>
            {humanize(s)}
          </button>
        ))}
      </div>
      <TableToolbar>
        <NativeSelect className="sm:w-44" aria-label="Leave type" value={values.leaveType ?? ''} placeholder="All leave types" onChange={(e) => set({ leaveType: e.target.value })} options={(cal.data?.leaveTypes ?? []).map((t) => ({ value: t.code, label: t.label }))} />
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
        empty={<EmptyState icon={<CalendarCheck2 />} title={values.status === 'PENDING' ? 'Nothing waiting' : 'No leave requests'} description={values.status === 'PENDING' ? 'All leave requests have been decided.' : undefined} />}
      />
    </>
  );
}

