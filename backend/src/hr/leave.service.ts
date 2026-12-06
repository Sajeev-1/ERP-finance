import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { assertBranchAccess, branchFilter, hasPermission } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { parseDateOnly, toDateOnlyString } from '../common/utils/dates.js';
import { SequenceService } from '../database/sequence.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { LeaveQueryDto, MyLeaveRequestDto } from './dto/hr.dto.js';
import { EmployeesService, type EmployeeLean } from './employees.service.js';
import { leaveDayCount, workingDates, type WorkCalendar } from './hr-calendar.js';
import { PayrollLockService } from './payroll-lock.service.js';
import { LeaveRequest } from './schemas/leave-request.schema.js';

type LeaveLean = LeaveRequest & { _id: Types.ObjectId };
const OPEN: Array<LeaveRequest['status']> = ['PENDING', 'APPROVED'];

export interface LeaveDay {
  date: string;
  /** 1 for a full day, 0.5 for a half day. */
  fraction: number;
  paid: boolean;
  leaveType: string;
  label: string;
}

@Injectable()
export class LeaveService {
  constructor(
    @InjectModel(LeaveRequest.name) private readonly model: Model<LeaveRequest>,
    private readonly employees: EmployeesService,
    private readonly settings: SettingsService,
    private readonly locks: PayrollLockService,
    private readonly sequences: SequenceService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async calendar(): Promise<WorkCalendar> {
    const hr = await this.settings.section('hr');
    return { weeklyOffDays: hr.weeklyOffDays, holidays: hr.holidays.map((h) => h.date) };
  }

  async list(query: LeaveQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, ...branchFilter(user, query.branchId) };
    if (query.employeeId) filter.employeeId = new Types.ObjectId(query.employeeId);
    if (query.status) filter.status = query.status;
    if (query.leaveType) filter.leaveType = query.leaveType;
    if (query.from) filter.toDate = { $gte: parseDateOnly(query.from) };
    if (query.to) filter.fromDate = { $lte: parseDateOnly(query.to) };
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .sort(buildSort(query.sort, ['fromDate', 'createdAt', 'status'], { createdAt: -1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('employeeId', 'employeeNumber fullName designation')
        .populate('branchId', 'code name')
        .populate('createdBy', 'fullName')
        .populate('decidedBy', 'fullName')
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  async pendingCount(user: AuthUser): Promise<number> {
    return this.model.countDocuments({ ...NOT_DELETED, ...branchFilter(user), status: 'PENDING' }).exec();
  }

  /** Entitlement, taken, pending and remaining days per leave type for a calendar year. */
  async balances(employee: EmployeeLean, year: number) {
    const { leaveTypes } = await this.settings.section('hr');
    const start = new Date(Date.UTC(year, 0, 1));
    const end = new Date(Date.UTC(year, 11, 31));
    const rows = await this.model
      .aggregate<{ _id: { type: string; status: string }; days: number }>([
        { $match: { ...NOT_DELETED, employeeId: employee._id, status: { $in: OPEN }, fromDate: { $gte: start, $lte: end } } },
        { $group: { _id: { type: '$leaveType', status: '$status' }, days: { $sum: '$days' } } },
      ])
      .exec();
    const sum = (type: string, status: string) => rows.find((r) => r._id.type === type && r._id.status === status)?.days ?? 0;
    return leaveTypes.map((t) => {
      const taken = sum(t.code, 'APPROVED');
      const pending = sum(t.code, 'PENDING');
      return {
        leaveType: t.code,
        label: t.label,
        paid: t.paid,
        entitlement: t.daysPerYear,
        taken,
        pending,
        remaining: t.daysPerYear > 0 ? Math.max(0, t.daysPerYear - taken - pending) : null,
      };
    });
  }

  async request(dto: MyLeaveRequestDto & { employeeId: string }, user: AuthUser, opts: { self: boolean }) {
    const employee = opts.self ? await this.selfEmployee(user) : await this.employees.getRaw(dto.employeeId, user);
    if (!opts.self && !hasPermission(user, 'leave.manage')) throw new ForbiddenException('Recording leave for other employees requires leave.manage');
    if (employee.status !== 'ACTIVE') throw new BadRequestException(`${employee.fullName} is not an active employee`);
    const { leaveTypes } = await this.settings.section('hr');
    const type = leaveTypes.find((t) => t.code === dto.leaveType);
    if (!type) throw new BadRequestException(`Unknown leave type ${dto.leaveType}`);

    const fromDate = parseDateOnly(dto.fromDate);
    const toDate = parseDateOnly(dto.toDate);
    if (toDate < fromDate) throw new BadRequestException('The end date is before the start date');
    if (fromDate.getUTCFullYear() !== toDate.getUTCFullYear()) throw new BadRequestException('Split leave that crosses into a new year into two requests');
    if (fromDate < employee.joinDate) throw new BadRequestException(`Leave cannot start before the join date (${toDateOnlyString(employee.joinDate)})`);
    const days = leaveDayCount(fromDate, toDate, !!dto.halfDay, await this.calendar());
    if (Number.isNaN(days)) throw new BadRequestException('A half day must be a single working day');
    if (days === 0) throw new BadRequestException('The selected dates are all weekly off days or holidays');

    await this.assertNoOverlap(employee._id, fromDate, toDate);
    await this.assertBalance(employee, type, days, fromDate.getUTCFullYear());
    await this.locks.assertOpen(employee.branchId, [fromDate, toDate], 'leave');

    const created = await this.model.create({
      requestNumber: await this.sequences.nextNumber('LV', [fromDate.getUTCFullYear()], 5),
      employeeId: employee._id,
      branchId: employee.branchId,
      leaveType: type.code,
      leaveTypeLabel: type.label,
      paid: type.paid,
      fromDate,
      toDate,
      halfDay: !!dto.halfDay,
      days,
      reason: dto.reason ?? '',
      status: 'PENDING',
      createdBy: new Types.ObjectId(user.id),
    });
    await this.audit.record({ action: 'leave.request', entity: 'leave-requests', entityId: String(created._id), user, branchId: employee.branchId, after: created.toObject() });
    this.notifications.safely(
      this.notifications.notifyByPermission(
        'leave.approve',
        employee.branchId,
        { type: 'leave.requested', title: 'Leave request awaiting approval', message: `${employee.fullName}: ${type.label}, ${days} day${days === 1 ? '' : 's'} from ${toDateOnlyString(fromDate)}`, level: 'ACTION', link: '/hr/leave?status=PENDING' },
        { excludeUserIds: [user.id, ...(employee.userId ? [String(employee.userId)] : [])] },
      ),
      'leave.requested',
    );
    return this.findById(String(created._id));
  }

  async approve(id: string, note: string | undefined, user: AuthUser) {
    const leave = await this.getScoped(id, user);
    if (leave.status !== 'PENDING') throw new BadRequestException(`Only pending requests can be approved (status: ${leave.status})`);
    const employee = await this.employees.getRaw(leave.employeeId);
    this.assertIndependent(leave, employee, user);
    const { leaveTypes } = await this.settings.section('hr');
    const type = leaveTypes.find((t) => t.code === leave.leaveType);
    // Re-check against the current balance (other requests may have been approved meanwhile).
    if (type) await this.assertBalance(employee, type, 0, leave.fromDate.getUTCFullYear(), leave._id);
    await this.locks.assertOpen(leave.branchId, [leave.fromDate, leave.toDate], 'leave');
    return this.decide(leave, employee, 'APPROVED', note, user);
  }

  async reject(id: string, note: string | undefined, user: AuthUser) {
    const leave = await this.getScoped(id, user);
    if (leave.status !== 'PENDING') throw new BadRequestException(`Only pending requests can be rejected (status: ${leave.status})`);
    const employee = await this.employees.getRaw(leave.employeeId);
    this.assertIndependent(leave, employee, user);
    return this.decide(leave, employee, 'REJECTED', note, user);
  }

  /** Requesters (or the employee) may withdraw a pending request; approvers may cancel approved leave. */
  async cancel(id: string, user: AuthUser, opts: { self: boolean }) {
    const leave = opts.self ? await this.getOwn(id, user) : await this.getScoped(id, user);
    const employee = await this.employees.getRaw(leave.employeeId);
    if (leave.status === 'PENDING') {
      const own = String(leave.createdBy) === user.id || String(employee.userId ?? '') === user.id;
      if (!own && !hasPermission(user, 'leave.manage') && !hasPermission(user, 'leave.approve')) throw new ForbiddenException('You cannot cancel this request');
    } else if (leave.status === 'APPROVED') {
      if (opts.self || (!hasPermission(user, 'leave.approve') && !hasPermission(user, 'leave.manage'))) {
        throw new ForbiddenException('Approved leave can only be cancelled by HR or an approver');
      }
      await this.locks.assertOpen(leave.branchId, [leave.fromDate, leave.toDate], 'leave');
    } else {
      throw new BadRequestException(`This request is already ${leave.status.toLowerCase()}`);
    }
    return this.decide(leave, employee, 'CANCELLED', undefined, user);
  }

  async findById(id: string) {
    const leave = await this.model
      .findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED })
      .populate('employeeId', 'employeeNumber fullName designation')
      .populate('branchId', 'code name')
      .populate('createdBy', 'fullName')
      .populate('decidedBy', 'fullName')
      .lean()
      .exec();
    if (!leave) throw new NotFoundException('Leave request not found');
    return leave;
  }

  async listOwn(user: AuthUser) {
    const employee = await this.selfEmployee(user);
    return this.model.find({ ...NOT_DELETED, employeeId: employee._id }).sort({ fromDate: -1 }).limit(100).populate('decidedBy', 'fullName').lean().exec();
  }

  /** Approved leave as individual working days, keyed by employee id (for attendance and payroll). */
  async approvedDays(employeeIds: Types.ObjectId[], start: Date, end: Date): Promise<Map<string, Map<string, LeaveDay>>> {
    const out = new Map<string, Map<string, LeaveDay>>();
    if (!employeeIds.length) return out;
    const calendar = await this.calendar();
    const leaves = await this.model
      .find({ ...NOT_DELETED, employeeId: { $in: employeeIds }, status: 'APPROVED', fromDate: { $lte: end }, toDate: { $gte: start } })
      .lean()
      .exec();
    for (const l of leaves) {
      const days = out.get(String(l.employeeId)) ?? new Map<string, LeaveDay>();
      for (const d of workingDates(l.fromDate, l.toDate, calendar)) {
        if (d < start || d > end) continue;
        const key = toDateOnlyString(d);
        days.set(key, { date: key, fraction: l.halfDay ? 0.5 : 1, paid: l.paid, leaveType: l.leaveType, label: l.leaveTypeLabel });
      }
      out.set(String(l.employeeId), days);
    }
    return out;
  }

  // ── helpers ──────────────────────────────────────────────────────────

  async selfEmployee(user: AuthUser): Promise<EmployeeLean> {
    const employee = await this.employees.findByUser(user.id);
    if (!employee) throw new NotFoundException('Your sign-in is not linked to an employee record. Ask HR to link it.');
    return employee;
  }

  private async getScoped(id: string, user: AuthUser): Promise<LeaveLean> {
    const leave = await this.model.findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED }).lean().exec();
    if (!leave) throw new NotFoundException('Leave request not found');
    assertBranchAccess(user, leave.branchId);
    return leave as LeaveLean;
  }

  private async getOwn(id: string, user: AuthUser): Promise<LeaveLean> {
    const employee = await this.selfEmployee(user);
    const leave = await this.model.findOne({ _id: new Types.ObjectId(id), employeeId: employee._id, ...NOT_DELETED }).lean().exec();
    if (!leave) throw new NotFoundException('Leave request not found');
    return leave as LeaveLean;
  }

  /** Maker-checker: nobody approves their own leave or a request they entered. */
  private assertIndependent(leave: LeaveLean, employee: EmployeeLean, user: AuthUser) {
    if (String(employee.userId ?? '') === user.id) throw new ForbiddenException('You cannot decide on your own leave');
    if (String(leave.createdBy ?? '') === user.id) throw new ForbiddenException('Another approver must decide on a request you entered');
  }

  private async decide(leave: LeaveLean, employee: EmployeeLean, status: 'APPROVED' | 'REJECTED' | 'CANCELLED', note: string | undefined, user: AuthUser) {
    const updated = await this.model
      .findOneAndUpdate(
        { _id: leave._id, status: leave.status },
        { $set: { status, decidedBy: new Types.ObjectId(user.id), decidedAt: new Date(), decisionNote: note ?? '', updatedBy: new Types.ObjectId(user.id) } },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!updated) throw new BadRequestException('The request changed meanwhile; reload and try again');
    await this.audit.record({ action: `leave.${status.toLowerCase()}`, entity: 'leave-requests', entityId: String(leave._id), user, branchId: leave.branchId, before: { status: leave.status }, after: { status, note: note ?? '' } });
    const verb = status === 'APPROVED' ? 'approved' : status === 'REJECTED' ? 'rejected' : 'cancelled';
    this.notifications.safely(
      this.notifications.notifyUsers([employee.userId, leave.createdBy].filter((id) => id && String(id) !== user.id), {
        type: `leave.${verb}`,
        title: `Leave ${verb}`,
        message: `${leave.leaveTypeLabel}, ${toDateOnlyString(leave.fromDate)}${leave.toDate > leave.fromDate ? ` to ${toDateOnlyString(leave.toDate)}` : ''}${note ? ` — ${note}` : ''}`,
        level: status === 'APPROVED' ? 'SUCCESS' : 'WARNING',
        link: '/me',
      }),
      `leave.${verb}`,
    );
    return this.findById(String(leave._id));
  }

  private async assertNoOverlap(employeeId: Types.ObjectId, from: Date, to: Date) {
    const clash = await this.model
      .findOne({ ...NOT_DELETED, employeeId, status: { $in: OPEN }, fromDate: { $lte: to }, toDate: { $gte: from } })
      .select('requestNumber status')
      .lean()
      .exec();
    if (clash) throw new BadRequestException(`These dates overlap ${clash.requestNumber} (${clash.status.toLowerCase()})`);
  }

  /** `extra` days on top of open requests must fit the entitlement (types with daysPerYear > 0). */
  private async assertBalance(employee: EmployeeLean, type: { code: string; label: string; daysPerYear: number }, extra: number, year: number, excluding?: Types.ObjectId) {
    if (type.daysPerYear <= 0) return;
    const [row] = await this.model
      .aggregate<{ days: number }>([
        {
          $match: {
            ...NOT_DELETED,
            employeeId: employee._id,
            leaveType: type.code,
            status: excluding ? 'APPROVED' : { $in: OPEN },
            fromDate: { $gte: new Date(Date.UTC(year, 0, 1)), $lte: new Date(Date.UTC(year, 11, 31)) },
          },
        },
        { $group: { _id: null, days: { $sum: '$days' } } },
      ])
      .exec();
    const used = row?.days ?? 0;
    const pending = excluding ? ((await this.model.findById(excluding).select('days').lean().exec())?.days ?? 0) : 0;
    if (used + extra + pending > type.daysPerYear) {
      const left = Math.max(0, type.daysPerYear - used);
      throw new BadRequestException(`${employee.fullName} has ${left} day${left === 1 ? '' : 's'} of ${type.label.toLowerCase()} left for ${year}${excluding ? '' : ' (including pending requests)'}`);
    }
  }

}
