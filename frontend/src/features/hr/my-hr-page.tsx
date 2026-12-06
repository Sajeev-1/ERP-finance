import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarHeart, FileText, UserRound } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmDialog } from '@/components/common/confirm-dialog';
import { DetailList } from '@/components/common/detail-list';
import { InitialsAvatar } from '@/components/common/initials-avatar';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { EmptyState, QueryState } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { DataTable, type Column } from '@/components/tables/data-table';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiPost } from '@/lib/api/http';
import { formatDate, formatLkr, humanize } from '@/lib/format';
import { formatDays, monthName, type LeaveRequest, type MyHr } from './api';
import { leaveDates, LeaveRequestDialog } from './leave-pages';

type MySlip = NonNullable<MyHr['payslips']>[number];

export function MyHrPage() {
  const qc = useQueryClient();
  const query = useQuery({ queryKey: ['me', 'hr'], queryFn: () => apiGet<MyHr>('/me/hr') });
  const cancel = async (id: string) => {
    try {
      await apiPost(`/me/hr/leave/${id}/cancel`);
      toast.success('Leave request cancelled');
      void qc.invalidateQueries({ queryKey: ['me', 'hr'] });
    } catch (e) {
      toast.error(errorMessage(e));
    }
  };
  const requestColumns: Column<LeaveRequest>[] = [
    { key: 'type', header: 'Leave', cell: (r) => <span className="font-medium">{r.leaveTypeLabel}</span> },
    { key: 'dates', header: 'Dates', cell: (r) => leaveDates(r) },
    { key: 'days', header: 'Days', align: 'right', cell: (r) => r.days },
    { key: 'status', header: 'Status', cell: (r) => <StatusBadge status={r.status} /> },
    { key: 'note', header: 'Note', cell: (r) => r.decisionNote || '—', hideOnMobile: true },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      align: 'right',
      cell: (r) =>
        r.status === 'PENDING' ? (
          <ConfirmDialog title="Cancel this leave request?" destructive confirmLabel="Cancel request" onConfirm={() => cancel(r._id)} trigger={<Button size="xs" variant="ghost">Cancel</Button>} />
        ) : null,
    },
  ];
  const slipColumns: Column<MySlip>[] = [
    { key: 'period', header: 'Month', cell: (s) => <span className="font-medium">{monthName(s.year, s.month)}</span> },
    { key: 'gross', header: 'Gross', align: 'right', cell: (s) => formatLkr(s.grossCents), hideOnMobile: true },
    { key: 'net', header: 'Net pay', align: 'right', cell: (s) => <span className="font-semibold">{formatLkr(s.netCents)}</span> },
    { key: 'status', header: 'Status', cell: (s) => <StatusBadge status={s.status} label={s.status === 'PAID' ? 'Paid' : 'Approved'} /> },
  ];
  return (
    <QueryState query={query}>
      {(me) =>
        !me.linked || !me.employee ? (
          <>
            <PageHeader title="My HR" description="Leave and payslips" />
            <EmptyState icon={<UserRound />} title="No employee record linked" description="Your sign-in is not linked to an employee record yet. Ask HR to link it to see your leave balances and payslips." />
          </>
        ) : (
          <>
            <PageHeader
              eyebrow="Self-service"
              title={
                <span className="flex items-center gap-3">
                  <InitialsAvatar name={me.employee.fullName} className="size-11 text-sm" /> {me.employee.fullName}
                </span>
              }
              description={`${me.employee.employeeNumber} · ${me.employee.designation}${me.employee.department ? ` · ${me.employee.department}` : ''}`}
              actions={me.employee.status === 'ACTIVE' ? <LeaveRequestDialog self balances={me.balances} /> : null}
            />
            <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
              {(me.balances ?? []).map((b, i) => (
                <StatCard
                  key={b.leaveType}
                  featured={i === 0}
                  icon={i === 0 ? <CalendarHeart /> : undefined}
                  label={`${b.label} · ${me.year}`}
                  value={b.remaining === null ? `${formatDays(b.taken)} taken` : `${b.remaining} left`}
                  hint={b.remaining === null ? (b.paid ? '' : 'Unpaid — deducted from salary') : `${b.taken} taken · ${b.pending} pending · ${b.entitlement} a year`}
                />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_22rem]">
              <div className="min-w-0 space-y-4">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">My leave requests</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DataTable columns={requestColumns} rows={me.requests} rowKey={(r) => r._id} empty={<EmptyState icon={<CalendarHeart />} title="No leave requests this year" />} />
                  </CardContent>
                </Card>
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">My payslips</CardTitle>
                  </CardHeader>
                  <CardContent>
                    <DataTable columns={slipColumns} rows={me.payslips} rowKey={(s) => s._id} rowHref={(s) => `/me/payslips/${s._id}`} empty={<EmptyState icon={<FileText />} title="No payslips yet" description="Payslips appear once a payroll run is approved." />} />
                  </CardContent>
                </Card>
              </div>
              <Card className="h-fit">
                <CardHeader>
                  <CardTitle className="text-base">Employment</CardTitle>
                </CardHeader>
                <CardContent>
                  <DetailList
                    columns={1}
                    items={[
                      { label: 'Employment type', value: humanize(me.employee.employmentType) },
                      { label: 'Joined', value: formatDate(me.employee.joinDate) },
                      { label: 'EPF number', value: me.employee.epfNumber || '—' },
                      { label: 'Salary account', value: me.employee.bank?.accountNumber ? `${me.employee.bank.bankName} ${me.employee.bank.accountNumber}` : 'Not on file' },
                      { label: 'Mobile', value: me.employee.mobile },
                    ]}
                  />
                  <p className="mt-4 text-xs text-muted-foreground">Something wrong? Contact HR to update your details.</p>
                </CardContent>
              </Card>
            </div>
          </>
        )
      }
    </QueryState>
  );
}
