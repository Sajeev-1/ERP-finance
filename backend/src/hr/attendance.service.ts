import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { assertBranchAccess } from '../common/branch-scope.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { addDaysUtc, businessToday, parseDateOnly, toDateOnlyString } from '../common/utils/dates.js';
import { SettingsService } from '../settings/settings.service.js';
import type { AttendanceDayQueryDto, AttendanceMonthQueryDto, SaveAttendanceDto } from './dto/hr.dto.js';
import { Employee } from './schemas/employee.schema.js';
import { isWorkingDay, monthRange } from './hr-calendar.js';
import { LeaveService, type LeaveDay } from './leave.service.js';
import { PayrollLockService } from './payroll-lock.service.js';
import { AttendanceRecord } from './schemas/attendance-record.schema.js';

type EmployeeRow = Pick<Employee, 'employeeNumber' | 'fullName' | 'designation' | 'department' | 'joinDate' | 'exitDate'> & { _id: Types.ObjectId };

/** Day codes in the monthly register. */
export type DayCode = 'P' | 'A' | 'H' | 'HO' | 'L' | 'LH' | 'UL' | 'OFF' | '';

export interface MonthSummary {
  workingDays: number;
  present: number;
  absent: number;
  halfDays: number;
  paidLeaveDays: number;
  unpaidLeaveDays: number;
  unmarked: number;
  overtimeHours: number;
  /** Absences + half-day absences + unpaid leave, on working days only. */
  noPayDays: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

@Injectable()
export class AttendanceService {
  constructor(
    @InjectModel(AttendanceRecord.name) private readonly model: Model<AttendanceRecord>,
    @InjectModel(Employee.name) private readonly employees: Model<Employee>,
    private readonly leave: LeaveService,
    private readonly locks: PayrollLockService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** The register for one branch and day: every employee on the payroll that day, with any mark and leave. */
  async day(query: AttendanceDayQueryDto, user: AuthUser) {
    const branchId = this.branchOf(query.branchId, user);
    const date = parseDateOnly(query.date);
    const [hr, staff] = await Promise.all([this.settings.section('hr'), this.staffOn(branchId, date, date)]);
    const ids = staff.map((e) => e._id);
    const [records, leave, locked] = await Promise.all([
      this.model.find({ employeeId: { $in: ids }, date }).populate('markedBy', 'fullName').lean().exec(),
      this.leave.approvedDays(ids, date, date),
      this.locks.isLocked(branchId, date.getUTCFullYear(), date.getUTCMonth() + 1),
    ]);
    const byEmployee = new Map(records.map((r) => [String(r.employeeId), r]));
    const key = toDateOnlyString(date);
    const holiday = hr.holidays.find((h) => h.date === key) ?? null;
    return {
      date: key,
      branchId: String(branchId),
      workingDay: isWorkingDay(date, { weeklyOffDays: hr.weeklyOffDays, holidaySet: new Set(hr.holidays.map((h) => h.date)) }),
      holiday,
      locked,
      future: date > businessToday(),
      rows: staff.map((e) => ({ employee: e, record: byEmployee.get(String(e._id)) ?? null, leave: leave.get(String(e._id))?.get(key) ?? null })),
    };
  }

  async save(dto: SaveAttendanceDto, user: AuthUser) {
    const branchId = this.branchOf(dto.branchId, user);
    const date = parseDateOnly(dto.date);
    if (date > businessToday()) throw new BadRequestException('Attendance cannot be marked for a future date');
    await this.locks.assertOpen(branchId, [date], 'attendance');
    const staff = await this.staffOn(branchId, date, date);
    const known = new Map(staff.map((e) => [String(e._id), e]));
    const leave = await this.leave.approvedDays(staff.map((e) => e._id), date, date);
    const key = toDateOnlyString(date);
    for (const entry of dto.entries) {
      const employee = known.get(entry.employeeId);
      if (!employee) throw new BadRequestException('One of the employees is not on this branch’s payroll on that date');
      const onLeave = leave.get(entry.employeeId)?.get(key);
      if (onLeave && onLeave.fraction === 1) throw new BadRequestException(`${employee.fullName} is on approved ${onLeave.label.toLowerCase()} that day`);
      if (entry.checkIn && entry.checkOut && entry.checkOut < entry.checkIn) throw new BadRequestException(`${employee.fullName}: check-out is before check-in`);
    }
    if (dto.entries.length) {
      await this.model.bulkWrite(
        dto.entries.map((e) => ({
          updateOne: {
            filter: { employeeId: new Types.ObjectId(e.employeeId), date },
            update: {
              $set: {
                branchId,
                status: e.status,
                checkIn: e.checkIn ?? null,
                checkOut: e.checkOut ?? null,
                overtimeHours: e.overtimeHours ?? 0,
                remarks: e.remarks ?? '',
                markedBy: new Types.ObjectId(user.id),
              },
            },
            upsert: true,
          },
        })),
      );
    }
    await this.audit.record({ action: 'attendance.save', entity: 'attendance', entityId: `${String(branchId)}:${key}`, user, branchId, metadata: { date: key, entries: dto.entries.length } });
    return this.day({ date: key, branchId: String(branchId) }, user);
  }

  /** Monthly register: a day code per employee per date plus the totals payroll uses. */
  async month(query: AttendanceMonthQueryDto, user: AuthUser) {
    const branchId = this.branchOf(query.branchId, user);
    const { start, end } = monthRange(query.year, query.month);
    const staff = await this.staffOn(branchId, start, end);
    const { codes, summaries } = await this.compute(staff, start, end);
    return {
      year: query.year,
      month: query.month,
      branchId: String(branchId),
      locked: await this.locks.isLocked(branchId, query.year, query.month),
      dates: this.dates(start, end).map(toDateOnlyString),
      rows: staff.map((e) => ({ employee: e, days: codes.get(String(e._id)) ?? {}, summary: summaries.get(String(e._id))! })),
    };
  }

  /** Totals for payroll: overtime hours and no-pay days per employee in the month. */
  async summariesFor(employees: EmployeeRow[], start: Date, end: Date): Promise<Map<string, MonthSummary>> {
    return (await this.compute(employees, start, end)).summaries;
  }

  // ── helpers ──────────────────────────────────────────────────────────

  private async compute(staff: EmployeeRow[], start: Date, end: Date) {
    const hr = await this.settings.section('hr');
    const calendar = { weeklyOffDays: hr.weeklyOffDays, holidaySet: new Set(hr.holidays.map((h) => h.date)) };
    const ids = staff.map((e) => e._id);
    const [records, leave] = await Promise.all([
      this.model.find({ employeeId: { $in: ids }, date: { $gte: start, $lte: end } }).lean().exec(),
      this.leave.approvedDays(ids, start, end),
    ]);
    const marks = new Map<string, Map<string, AttendanceRecord>>();
    for (const r of records) {
      const m = marks.get(String(r.employeeId)) ?? new Map<string, AttendanceRecord>();
      m.set(toDateOnlyString(r.date), r);
      marks.set(String(r.employeeId), m);
    }
    const today = businessToday();
    const codes = new Map<string, Record<string, DayCode>>();
    const summaries = new Map<string, MonthSummary>();
    for (const e of staff) {
      const id = String(e._id);
      const days: Record<string, DayCode> = {};
      const s: MonthSummary = { workingDays: 0, present: 0, absent: 0, halfDays: 0, paidLeaveDays: 0, unpaidLeaveDays: 0, unmarked: 0, overtimeHours: 0, noPayDays: 0 };
      for (const d of this.dates(start, end)) {
        const key = toDateOnlyString(d);
        const employed = d >= e.joinDate && (!e.exitDate || d <= e.exitDate);
        if (!employed) {
          days[key] = '';
          continue;
        }
        const mark = marks.get(id)?.get(key);
        const lv: LeaveDay | undefined = leave.get(id)?.get(key);
        s.overtimeHours += mark?.overtimeHours ?? 0;
        if (!isWorkingDay(d, calendar)) {
          days[key] = mark?.status === 'PRESENT' ? 'P' : 'OFF';
          continue;
        }
        s.workingDays += 1;
        if (lv) {
          if (lv.paid) s.paidLeaveDays += lv.fraction;
          else s.unpaidLeaveDays += lv.fraction;
          let noPay = lv.paid ? 0 : lv.fraction;
          if (lv.fraction < 1) {
            // Half-day leave: the other half follows the mark (absent = unpaid).
            if (mark?.status === 'ABSENT') noPay += 0.5;
            else s.present += 0.5;
          }
          s.noPayDays += noPay;
          days[key] = !lv.paid ? 'UL' : lv.fraction < 1 ? 'LH' : 'L';
          continue;
        }
        switch (mark?.status) {
          case 'ABSENT':
            s.absent += 1;
            s.noPayDays += 1;
            days[key] = 'A';
            break;
          case 'HALF_DAY':
            s.halfDays += 1;
            s.present += 0.5;
            s.noPayDays += 0.5;
            days[key] = 'H';
            break;
          case 'HOLIDAY':
            days[key] = 'HO';
            break;
          case 'PRESENT':
            s.present += 1;
            days[key] = 'P';
            break;
          default:
            // Unmarked past working days count as present (attendance marking is optional).
            if (d <= today) s.unmarked += 1;
            days[key] = '';
        }
      }
      s.overtimeHours = round2(s.overtimeHours);
      codes.set(id, days);
      summaries.set(id, s);
    }
    return { codes, summaries };
  }

  private dates(start: Date, end: Date): Date[] {
    const out: Date[] = [];
    for (let d = start; d <= end; d = addDaysUtc(d, 1)) out.push(d);
    return out;
  }

  /** Employees of the branch employed at any point in [start, end] (suspended staff excluded). */
  private async staffOn(branchId: Types.ObjectId, start: Date, end: Date): Promise<EmployeeRow[]> {
    return (await this.employees
      .find({ ...NOT_DELETED, branchId, status: { $ne: 'SUSPENDED' }, joinDate: { $lte: end }, $or: [{ exitDate: null }, { exitDate: { $gte: start } }] })
      .select('employeeNumber fullName designation department joinDate exitDate')
      .sort({ fullName: 1 })
      .lean()
      .exec()) as EmployeeRow[];
  }

  /** Attendance is kept per branch: an explicit branch, else the user's own. */
  private branchOf(requested: string | undefined, user: AuthUser): Types.ObjectId {
    const branchId = requested ?? user.branchId;
    assertBranchAccess(user, branchId);
    return new Types.ObjectId(branchId);
  }
}
