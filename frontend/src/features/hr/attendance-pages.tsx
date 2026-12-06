import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarDays, ChevronLeft, ChevronRight, ClipboardCheck, Clock, Loader2, Lock, Save, UserCheck, UserX } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PersonCell } from '@/components/common/initials-avatar';
import { PageHeader } from '@/components/common/page-header';
import { StatCard } from '@/components/common/stat-card';
import { EmptyState, ErrorState, LoadingBlock } from '@/components/common/states';
import { StatusBadge } from '@/components/common/status-badge';
import { NativeSelect } from '@/components/forms/native-select';
import { useAuth, useCan } from '@/hooks/use-auth';
import { useListParams } from '@/hooks/use-list-params';
import { errorMessage } from '@/lib/api/errors';
import { apiGet, apiPut } from '@/lib/api/http';
import { addDays, businessToday, formatDate } from '@/lib/format';
import { cn } from '@/lib/utils';
import { useAccessibleBranches } from '@/features/shared/api';
import { ATTENDANCE_STATUSES, MONTHS, monthName, type AttendanceDay, type DayCode, type MonthRegister } from './api';

type Status = (typeof ATTENDANCE_STATUSES)[number];
interface Entry {
  status: Status | '';
  checkIn: string;
  checkOut: string;
  overtimeHours: string;
  remarks: string;
}

const STATUS_SHORT: Record<Status, string> = { PRESENT: 'Present', ABSENT: 'Absent', HALF_DAY: 'Half', HOLIDAY: 'Holiday' };

/** Single-branch picker: attendance is always marked for one branch at a time. */
function BranchPicker({ value, onChange }: { value?: string; onChange: (id: string) => void }) {
  const { user } = useAuth();
  const branches = useAccessibleBranches();
  if (!user || (!user.allBranches && user.branches.length <= 1)) return null;
  return <NativeSelect aria-label="Branch" className="sm:w-52" value={value ?? ''} onChange={(e) => onChange(e.target.value)} placeholder="My branch" options={(branches.data ?? []).map((b) => ({ value: b._id, label: `${b.code} — ${b.name}` }))} />;
}

function ViewTabs({ view, onChange }: { view: string; onChange: (v: string) => void }) {
  return (
    <Tabs value={view} onValueChange={onChange}>
      <TabsList>
        <TabsTrigger value="day">
          <ClipboardCheck /> Daily register
        </TabsTrigger>
        <TabsTrigger value="month">
          <CalendarDays /> Month view
        </TabsTrigger>
      </TabsList>
    </Tabs>
  );
}

export function AttendancePage() {
  const today = businessToday();
  const { values, set } = useListParams({ view: 'day' });
  const view = values.view || 'day';
  return (
    <>
      <PageHeader eyebrow="HR & Payroll" title="Attendance" description="Unmarked working days count as present. Absences, half days and unpaid leave become no-pay days in payroll." />
      <div className="no-print mb-4 flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
        <ViewTabs view={view} onChange={(v) => set({ view: v })} />
        <div className="flex-1" />
        <BranchPicker value={values.branchId} onChange={(branchId) => set({ branchId })} />
      </div>
      {view === 'month' ? <MonthView branchId={values.branchId} year={Number(values.year) || Number(today.slice(0, 4))} month={Number(values.month) || Number(today.slice(5, 7))} onMonth={(year, month) => set({ year, month })} /> : <DayView branchId={values.branchId} date={values.date || today} onDate={(date) => set({ date })} />}
    </>
  );
}

// ── Daily register ───────────────────────────────────────────────────────

function DayView({ branchId, date, onDate }: { branchId?: string; date: string; onDate: (d: string) => void }) {
  const qc = useQueryClient();
  const canManage = useCan('attendance.manage');
  const today = businessToday();
  const query = useQuery({ queryKey: ['hr', 'attendance', 'day', date, branchId ?? ''], queryFn: () => apiGet<AttendanceDay>('/hr/attendance/day', { date, branchId }) });
  const [entries, setEntries] = useState<Record<string, Entry>>({});
  const data = query.data;

  useEffect(() => {
    if (!data) return;
    const next: Record<string, Entry> = {};
    for (const r of data.rows) {
      next[r.employee._id] = r.record
        ? { status: r.record.status, checkIn: r.record.checkIn ?? '', checkOut: r.record.checkOut ?? '', overtimeHours: r.record.overtimeHours ? String(r.record.overtimeHours) : '', remarks: r.record.remarks ?? '' }
        : { status: '', checkIn: '', checkOut: '', overtimeHours: '', remarks: '' };
    }
    setEntries(next);
  }, [data]);

  const editable = !!data && canManage && !data.locked && !data.future;
  const dirty = useMemo(() => {
    if (!data) return [];
    return data.rows.filter((r) => {
      const e = entries[r.employee._id];
      if (!e || !e.status) return false;
      const rec = r.record;
      return !rec || rec.status !== e.status || (rec.checkIn ?? '') !== e.checkIn || (rec.checkOut ?? '') !== e.checkOut || String(rec.overtimeHours || '') !== e.overtimeHours || (rec.remarks ?? '') !== e.remarks;
    });
  }, [data, entries]);

  const save = useMutation({
    mutationFn: () =>
      apiPut<AttendanceDay>('/hr/attendance/day', {
        date,
        ...(branchId ? { branchId } : {}),
        entries: dirty.map((r) => {
          const e = entries[r.employee._id];
          return { employeeId: r.employee._id, status: e.status, checkIn: e.checkIn || null, checkOut: e.checkOut || null, overtimeHours: Number(e.overtimeHours) || 0, ...(e.remarks.trim() ? { remarks: e.remarks.trim() } : {}) };
        }),
      }),
    onSuccess: (d) => {
      qc.setQueryData(['hr', 'attendance', 'day', date, branchId ?? ''], d);
      void qc.invalidateQueries({ queryKey: ['hr', 'attendance', 'month'] });
      toast.success(`Attendance saved for ${formatDate(date)}`);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const update = (id: string, patch: Partial<Entry>) => setEntries((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } }));
  const markAll = (status: Status) =>
    setEntries((prev) => {
      const next = { ...prev };
      for (const r of data?.rows ?? []) if (!(r.leave && r.leave.fraction === 1) && !next[r.employee._id]?.status) next[r.employee._id] = { ...next[r.employee._id], status };
      return next;
    });

  const counts = useMemo(() => {
    const c = { PRESENT: 0, ABSENT: 0, HALF_DAY: 0, LEAVE: 0, UNMARKED: 0 };
    for (const r of data?.rows ?? []) {
      const s = entries[r.employee._id]?.status;
      if (r.leave && r.leave.fraction === 1) c.LEAVE += 1;
      else if (s === 'PRESENT') c.PRESENT += 1;
      else if (s === 'ABSENT') c.ABSENT += 1;
      else if (s === 'HALF_DAY') c.HALF_DAY += 1;
      else c.UNMARKED += 1;
    }
    return c;
  }, [data, entries]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Previous day" onClick={() => onDate(addDays(date, -1))}>
          <ChevronLeft />
        </Button>
        <Input type="date" aria-label="Date" className="w-44" value={date} max={today} onChange={(e) => e.target.value && onDate(e.target.value)} />
        <Button variant="outline" size="icon" aria-label="Next day" disabled={date >= today} onClick={() => onDate(addDays(date, 1))}>
          <ChevronRight />
        </Button>
        {date !== today ? (
          <Button variant="ghost" onClick={() => onDate(today)}>
            Today
          </Button>
        ) : null}
        <span className="text-sm text-muted-foreground">{new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'UTC' })}</span>
      </div>
      {query.isPending ? <LoadingBlock /> : query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
      {data ? (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <StatCard label="Present" icon={<UserCheck />} tone={counts.PRESENT ? 'success' : 'default'} value={counts.PRESENT} hint={`${counts.UNMARKED} not marked`} />
            <StatCard label="Absent" icon={<UserX />} tone={counts.ABSENT ? 'danger' : 'default'} value={counts.ABSENT} />
            <StatCard label="Half day" icon={<Clock />} tone={counts.HALF_DAY ? 'warning' : 'default'} value={counts.HALF_DAY} />
            <StatCard label="On leave" icon={<CalendarDays />} value={counts.LEAVE} />
          </div>
          {data.locked ? (
            <Alert className="mb-4">
              <Lock />
              <AlertDescription>Payroll for {monthName(Number(date.slice(0, 4)), Number(date.slice(5, 7)))} is posted, so this register is read-only.</AlertDescription>
            </Alert>
          ) : null}
          {!data.workingDay ? (
            <Alert className="mb-4">
              <CalendarDays />
              <AlertDescription>{data.holiday ? `${data.holiday.name} — public holiday.` : 'Weekly off day.'} Marks are optional; only overtime matters today.</AlertDescription>
            </Alert>
          ) : null}
          {data.rows.length === 0 ? (
            <EmptyState icon={<ClipboardCheck />} title="No employees on this branch" description="Employees appear here from their join date until they leave." action={<Button asChild variant="outline"><Link to="/hr/employees">Go to employees</Link></Button>} />
          ) : (
            <Card className="py-0">
              <CardContent className="p-0">
                {editable ? (
                  <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
                    <span className="text-sm text-muted-foreground">Fill unmarked as</span>
                    <Button size="sm" variant="outline" onClick={() => markAll('PRESENT')}>
                      Present
                    </Button>
                    {!data.workingDay ? (
                      <Button size="sm" variant="outline" onClick={() => markAll('HOLIDAY')}>
                        Holiday
                      </Button>
                    ) : null}
                  </div>
                ) : null}
                <ul className="divide-y">
                  {data.rows.map((r) => {
                    const e = entries[r.employee._id];
                    const fullLeave = !!r.leave && r.leave.fraction === 1;
                    const disabled = !editable || fullLeave;
                    return (
                      <li key={r.employee._id} className="grid grid-cols-1 gap-3 px-4 py-3 lg:grid-cols-[minmax(12rem,1fr)_auto_minmax(0,1.4fr)] lg:items-center">
                        <div className="flex items-center justify-between gap-2">
                          <PersonCell name={r.employee.fullName} sub={`${r.employee.employeeNumber} · ${r.employee.designation}`} />
                          {r.leave ? <StatusBadge status="LEAVE" label={`${r.leave.label}${r.leave.fraction < 1 ? ' · ½' : ''}`} tone={r.leave.paid ? 'info' : 'warning'} /> : null}
                        </div>
                        {fullLeave ? (
                          <p className="text-sm text-muted-foreground lg:col-span-2">On approved leave — no mark needed.</p>
                        ) : (
                          <>
                            <div role="radiogroup" aria-label={`Status for ${r.employee.fullName}`} className="inline-flex w-fit rounded-xl border bg-muted/40 p-0.5">
                              {ATTENDANCE_STATUSES.filter((s) => s !== 'HOLIDAY' || !data.workingDay).map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  role="radio"
                                  aria-checked={e?.status === s}
                                  disabled={disabled}
                                  onClick={() => update(r.employee._id, { status: s })}
                                  className={cn(
                                    'rounded-[10px] px-3 py-1.5 text-xs font-medium transition-colors disabled:cursor-not-allowed',
                                    e?.status === s
                                      ? s === 'PRESENT'
                                        ? 'bg-emerald-600 text-white shadow-sm'
                                        : s === 'ABSENT'
                                          ? 'bg-rose-600 text-white shadow-sm'
                                          : s === 'HALF_DAY'
                                            ? 'bg-amber-500 text-white shadow-sm'
                                            : 'bg-slate-600 text-white shadow-sm'
                                      : 'text-muted-foreground hover:bg-background hover:text-foreground',
                                  )}
                                >
                                  {STATUS_SHORT[s]}
                                </button>
                              ))}
                            </div>
                            <div className="grid grid-cols-2 gap-2 sm:grid-cols-[8.5rem_8.5rem_5.5rem_1fr]">
                              <Input type="time" aria-label={`Check-in for ${r.employee.fullName}`} disabled={disabled} value={e?.checkIn ?? ''} onChange={(ev) => update(r.employee._id, { checkIn: ev.target.value })} />
                              <Input type="time" aria-label={`Check-out for ${r.employee.fullName}`} disabled={disabled} value={e?.checkOut ?? ''} onChange={(ev) => update(r.employee._id, { checkOut: ev.target.value })} />
                              <Input type="number" inputMode="decimal" min={0} max={16} step={0.5} placeholder="OT h" aria-label={`Overtime hours for ${r.employee.fullName}`} disabled={disabled} value={e?.overtimeHours ?? ''} onChange={(ev) => update(r.employee._id, { overtimeHours: ev.target.value })} />
                              <Input placeholder="Remarks" aria-label={`Remarks for ${r.employee.fullName}`} disabled={disabled} value={e?.remarks ?? ''} maxLength={200} onChange={(ev) => update(r.employee._id, { remarks: ev.target.value })} />
                            </div>
                          </>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          )}
          {editable && data.rows.length ? (
            <div className="sticky bottom-3 z-10 mt-4 flex items-center justify-end gap-3 rounded-2xl border bg-background/90 px-4 py-3 shadow-elevated backdrop-blur">
              <span className="text-sm text-muted-foreground">{dirty.length ? `${dirty.length} change${dirty.length === 1 ? '' : 's'} not saved` : 'All changes saved'}</span>
              <Button disabled={!dirty.length || save.isPending} onClick={() => save.mutate()}>
                {save.isPending ? <Loader2 className="animate-spin" /> : <Save />} Save register
              </Button>
            </div>
          ) : null}
        </>
      ) : null}
    </>
  );
}

// ── Month grid ───────────────────────────────────────────────────────────

const CODE_STYLE: Record<DayCode, string> = {
  P: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  A: 'bg-rose-500/20 text-rose-700 dark:text-rose-300',
  H: 'bg-amber-500/20 text-amber-800 dark:text-amber-300',
  HO: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  L: 'bg-sky-500/15 text-sky-700 dark:text-sky-300',
  LH: 'bg-sky-500/10 text-sky-700 dark:text-sky-300',
  UL: 'bg-orange-500/20 text-orange-800 dark:text-orange-300',
  OFF: 'text-muted-foreground/50',
  '': '',
};
const CODE_LABEL: Record<Exclude<DayCode, ''>, string> = { P: 'Present', A: 'Absent', H: 'Half day', HO: 'Holiday', L: 'Paid leave', LH: 'Half-day leave', UL: 'Unpaid leave', OFF: 'Off day' };

function MonthView({ branchId, year, month, onMonth }: { branchId?: string; year: number; month: number; onMonth: (y: number, m: number) => void }) {
  const today = businessToday();
  const query = useQuery({ queryKey: ['hr', 'attendance', 'month', year, month, branchId ?? ''], queryFn: () => apiGet<MonthRegister>('/hr/attendance/month', { year, month, branchId }) });
  const shift = (delta: number) => {
    const m = month + delta;
    onMonth(m < 1 ? year - 1 : m > 12 ? year + 1 : year, ((m + 11) % 12) + 1);
  };
  const atCurrent = `${year}-${String(month).padStart(2, '0')}` >= today.slice(0, 7);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button variant="outline" size="icon" aria-label="Previous month" onClick={() => shift(-1)}>
          <ChevronLeft />
        </Button>
        <NativeSelect aria-label="Month" className="w-36" value={String(month)} onChange={(e) => onMonth(year, Number(e.target.value))} options={MONTHS.map((m, i) => ({ value: String(i + 1), label: m }))} />
        <Input type="number" aria-label="Year" className="w-24" value={year} min={2000} max={2100} onChange={(e) => Number(e.target.value) >= 2000 && onMonth(Number(e.target.value), month)} />
        <Button variant="outline" size="icon" aria-label="Next month" disabled={atCurrent} onClick={() => shift(1)}>
          <ChevronRight />
        </Button>
        {query.data?.locked ? <StatusBadge status="POSTED" label="Payroll posted · locked" /> : null}
      </div>
      {query.isPending ? <LoadingBlock /> : query.error ? <ErrorState error={query.error} onRetry={() => void query.refetch()} /> : null}
      {query.data ? (
        query.data.rows.length === 0 ? (
          <EmptyState icon={<CalendarDays />} title="No employees this month" />
        ) : (
          <>
            <Card className="py-0">
              <CardContent className="overflow-x-auto p-0">
                <table className="w-full border-separate border-spacing-0 text-xs">
                  <thead>
                    <tr>
                      <th className="sticky left-0 z-10 min-w-44 border-b bg-card px-3 py-2 text-left font-medium text-muted-foreground">Employee</th>
                      {query.data.dates.map((d) => (
                        <th key={d} className={cn('w-7 min-w-7 border-b px-0 py-2 text-center font-medium tabular text-muted-foreground', d === today && 'text-primary')}>
                          <div>{Number(d.slice(8))}</div>
                          <div className="text-[10px] font-normal">{'SMTWTFS'[new Date(`${d}T00:00:00Z`).getUTCDay()]}</div>
                        </th>
                      ))}
                      <th className="border-b px-2 py-2 text-right font-medium text-muted-foreground">No-pay</th>
                      <th className="border-b px-3 py-2 text-right font-medium text-muted-foreground">OT h</th>
                    </tr>
                  </thead>
                  <tbody>
                    {query.data.rows.map((r) => (
                      <tr key={r.employee._id} className="hover:bg-muted/30">
                        <td className="sticky left-0 z-10 border-b bg-card px-3 py-1.5">
                          <div className="font-medium">{r.employee.fullName}</div>
                          <div className="text-[11px] text-muted-foreground">{r.employee.employeeNumber}</div>
                        </td>
                        {query.data!.dates.map((d) => {
                          const code = r.days[d] ?? '';
                          return (
                            <td key={d} className="w-7 min-w-7 border-b px-0 py-0.5 text-center">
                              {code ? (
                                <span title={`${formatDate(d)}: ${CODE_LABEL[code as Exclude<DayCode, ''>]}`} className={cn('inline-flex h-6 min-w-6 items-center justify-center rounded-md px-0.5 text-[10px] font-semibold', CODE_STYLE[code])}>
                                  {code === 'OFF' ? '·' : code}
                                </span>
                              ) : (
                                <span className="text-muted-foreground/30">–</span>
                              )}
                            </td>
                          );
                        })}
                        <td className={cn('border-b px-2 text-right font-semibold tabular', r.summary.noPayDays > 0 && 'text-destructive')}>{r.summary.noPayDays}</td>
                        <td className="border-b px-3 text-right tabular">{r.summary.overtimeHours}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
              {(Object.keys(CODE_LABEL) as Array<Exclude<DayCode, ''>>).map((c) => (
                <span key={c} className="inline-flex items-center gap-1.5">
                  <span className={cn('inline-flex h-5 min-w-5 items-center justify-center rounded px-0.5 text-[10px] font-semibold', CODE_STYLE[c])}>{c === 'OFF' ? '·' : c}</span>
                  {CODE_LABEL[c]}
                </span>
              ))}
              <span className="inline-flex items-center gap-1.5">
                <span className="text-muted-foreground/40">–</span> Not marked (counts as present)
              </span>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              {monthName(year, month)} · No-pay = absent + ½ per half day + unpaid leave, on working days. Overtime hours feed the overtime line in payroll.
            </p>
          </>
        )
      ) : null}
    </>
  );
}
