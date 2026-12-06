import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { assertBranchAccess, branchFilter, hasPermission, resolveWriteBranch } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { parseDateOnly, toDateOnlyString } from '../common/utils/dates.js';
import { maskNic, parseNic } from '../common/utils/nic.js';
import { escapeRegex, normalizeMobile } from '../common/utils/text.js';
import { SequenceService } from '../database/sequence.service.js';
import { User } from '../users/schemas/user.schema.js';
import type { CreateEmployeeDto, EmployeeQueryDto, SetEmployeeStatusDto, UpdateEmployeeDto } from './dto/hr.dto.js';
import { EXIT_STATUSES } from './hr.constants.js';
import { Employee } from './schemas/employee.schema.js';

export type EmployeeLean = Employee & { _id: Types.ObjectId };
const SENSITIVE_FIELDS = ['salary', 'bank', 'nic'] as const;

/** Employee data without salary, bank details or NIC, for audit trails readable by managers. */
function auditView(e: object | null): Record<string, unknown> | null {
  if (!e) return null;
  const copy: Record<string, unknown> = { ...(e as Record<string, unknown>) };
  for (const f of SENSITIVE_FIELDS) if (f in copy) copy[f] = '[HIDDEN]';
  return copy;
}

@Injectable()
export class EmployeesService {
  constructor(
    @InjectModel(Employee.name) private readonly model: Model<Employee>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly sequences: SequenceService,
    private readonly audit: AuditService,
  ) {}

  /** Hides salary and bank details and masks the NIC unless the caller may see them. */
  present(e: EmployeeLean, user: AuthUser) {
    const sensitive = hasPermission(user, 'employees.viewSensitive');
    const { salary, bank, ...rest } = e;
    return {
      ...rest,
      nic: sensitive ? (e.nic ?? null) : maskNic(e.nic),
      nicMasked: !sensitive && !!e.nic,
      ...(sensitive ? { salary, bank } : {}),
    };
  }

  async list(query: EmployeeQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, ...branchFilter(user, query.branchId) };
    if (query.status) filter.status = query.status;
    if (query.department) filter.department = query.department;
    if (query.employmentType) filter.employmentType = query.employmentType;
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [{ fullName: rx }, { employeeNumber: rx }, { designation: rx }, { nic: { $regex: `^${escapeRegex(query.search.toUpperCase())}` } }, { mobile: { $regex: `^${escapeRegex(normalizeMobile(query.search))}` } }];
    }
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .select('-salary -bank')
        .sort(buildSort(query.sort, ['fullName', 'employeeNumber', 'joinDate', 'createdAt'], { fullName: 1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('branchId', 'code name')
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items.map((e) => this.present(e as EmployeeLean, user)), total, query.page, query.limit);
  }

  /** Minimal active-employee list for pickers (attendance, leave). */
  async lookup(user: AuthUser, opts: { branchId?: string; search?: string; includeInactive?: boolean }) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, ...branchFilter(user, opts.branchId) };
    if (!opts.includeInactive) filter.status = 'ACTIVE';
    if (opts.search) {
      const rx = { $regex: escapeRegex(opts.search), $options: 'i' };
      filter.$or = [{ fullName: rx }, { employeeNumber: rx }];
    }
    return this.model.find(filter).select('employeeNumber fullName designation department branchId status').sort({ fullName: 1 }).limit(500).lean().exec();
  }

  async departments(user: AuthUser): Promise<string[]> {
    const values = await this.model.distinct('department', { ...NOT_DELETED, ...branchFilter(user) }).exec();
    return (values as string[]).filter(Boolean).sort((a, b) => a.localeCompare(b));
  }

  async getRaw(id: string | Types.ObjectId, user?: AuthUser): Promise<EmployeeLean> {
    const e = await this.model.findOne({ _id: new Types.ObjectId(String(id)), ...NOT_DELETED }).lean().exec();
    if (!e) throw new NotFoundException('Employee not found');
    if (user) assertBranchAccess(user, e.branchId);
    return e as EmployeeLean;
  }

  async findById(id: string, user: AuthUser) {
    const e = await this.model
      .findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED })
      .populate('branchId', 'code name')
      .populate('userId', 'fullName email status')
      .populate('createdBy', 'fullName')
      .lean()
      .exec();
    if (!e) throw new NotFoundException('Employee not found');
    assertBranchAccess(user, (e.branchId as unknown as { _id: Types.ObjectId })._id);
    return this.present(e as unknown as EmployeeLean, user);
  }

  /** Sign-in accounts linked to the given employees (for notifications). */
  async linkedUsers(employeeIds: Types.ObjectId[]): Promise<string[]> {
    const rows = await this.model.find({ _id: { $in: employeeIds }, userId: { $ne: null } }).select('userId').lean().exec();
    return rows.map((r) => String(r.userId));
  }

  async findByUser(userId: string): Promise<EmployeeLean | null> {
    return (await this.model.findOne({ userId: new Types.ObjectId(userId), ...NOT_DELETED }).lean().exec()) as EmployeeLean | null;
  }

  async create(dto: CreateEmployeeDto, user: AuthUser) {
    this.assertSensitiveWrite(dto, user);
    const branchId = resolveWriteBranch(user, dto.branchId);
    const identity = this.identity(dto);
    await this.assertUnique({ nic: identity.nic, userId: dto.userId ?? null });
    const joinDate = parseDateOnly(dto.joinDate);
    const confirmationDate = dto.confirmationDate ? this.afterJoin(dto.confirmationDate, joinDate, 'Confirmation date') : null;
    const created = await this.model.create({
      employeeNumber: await this.sequences.nextNumber('EMP', [], 6),
      branchId,
      userId: dto.userId ? new Types.ObjectId(dto.userId) : null,
      title: dto.title ?? null,
      fullName: dto.fullName,
      nameWithInitials: dto.nameWithInitials ?? null,
      ...identity,
      mobile: normalizeMobile(dto.mobile),
      email: dto.email ?? null,
      address: dto.address ?? '',
      department: dto.department ?? '',
      designation: dto.designation,
      employmentType: dto.employmentType,
      joinDate,
      confirmationDate,
      status: 'ACTIVE',
      epfEligible: dto.epfEligible,
      epfNumber: dto.epfNumber ?? null,
      salary: dto.salary,
      bank: { bankName: '', branchName: '', accountNumber: '', accountName: '', ...dto.bank },
      createdBy: new Types.ObjectId(user.id),
    });
    await this.audit.record({ action: 'employee.create', entity: 'employees', entityId: String(created._id), user, branchId, after: auditView(created.toObject()) });
    return this.findById(String(created._id), user);
  }

  async update(id: string, dto: UpdateEmployeeDto, user: AuthUser) {
    this.assertSensitiveWrite(dto, user);
    const existing = await this.getRaw(id, user);
    const set: Record<string, unknown> = { updatedBy: new Types.ObjectId(user.id) };
    if (dto.branchId && dto.branchId !== String(existing.branchId)) set.branchId = resolveWriteBranch(user, dto.branchId);
    if (dto.userId !== undefined) set.userId = dto.userId ? new Types.ObjectId(dto.userId) : null;
    for (const key of ['title', 'fullName', 'nameWithInitials', 'email', 'address', 'department', 'designation', 'employmentType', 'epfEligible', 'epfNumber'] as const) {
      if (dto[key] !== undefined) set[key] = dto[key] ?? (key === 'address' || key === 'department' ? '' : null);
    }
    if (dto.mobile) set.mobile = normalizeMobile(dto.mobile);
    if (dto.nic !== undefined || dto.dateOfBirth !== undefined || dto.gender !== undefined) {
      Object.assign(set, this.identity({ nic: dto.nic === undefined ? existing.nic : dto.nic, dateOfBirth: dto.dateOfBirth === undefined ? (existing.dateOfBirth ? toDateOnlyString(existing.dateOfBirth) : null) : dto.dateOfBirth, gender: dto.gender === undefined ? existing.gender : dto.gender }));
    }
    const joinDate = dto.joinDate ? parseDateOnly(dto.joinDate) : existing.joinDate;
    if (dto.joinDate) set.joinDate = joinDate;
    if (dto.confirmationDate !== undefined) set.confirmationDate = dto.confirmationDate ? this.afterJoin(dto.confirmationDate, joinDate, 'Confirmation date') : null;
    if (dto.salary) set.salary = dto.salary;
    if (dto.bank) set.bank = { bankName: '', branchName: '', accountNumber: '', accountName: '', ...dto.bank };
    await this.assertUnique({ nic: (set.nic as string | null | undefined) ?? undefined, userId: dto.userId }, existing._id);

    const after = await this.model.findByIdAndUpdate(existing._id, { $set: set }, { returnDocument: 'after' }).lean().exec();
    const sensitiveChanged = SENSITIVE_FIELDS.filter((f) => f in set && JSON.stringify(set[f]) !== JSON.stringify(existing[f]));
    await this.audit.record({
      action: 'employee.update',
      entity: 'employees',
      entityId: id,
      user,
      branchId: existing.branchId,
      before: auditView(existing),
      after: auditView(after),
      metadata: sensitiveChanged.length ? { sensitiveFieldsChanged: sensitiveChanged } : null,
    });
    return this.findById(id, user);
  }

  async setStatus(id: string, dto: SetEmployeeStatusDto, user: AuthUser) {
    const existing = await this.getRaw(id, user);
    const exiting = EXIT_STATUSES.includes(dto.status);
    if (exiting && !dto.exitDate) throw new BadRequestException('An exit date is required when an employee resigns or is terminated');
    const exitDate = exiting ? this.afterJoin(dto.exitDate!, existing.joinDate, 'Exit date') : null;
    await this.model
      .updateOne({ _id: existing._id }, { $set: { status: dto.status, exitDate, exitReason: exiting ? (dto.reason ?? '') : '', updatedBy: new Types.ObjectId(user.id) } })
      .exec();
    await this.audit.record({
      action: 'employee.status',
      entity: 'employees',
      entityId: id,
      user,
      branchId: existing.branchId,
      metadata: { from: existing.status, to: dto.status, exitDate: exitDate ? toDateOnlyString(exitDate) : null, reason: dto.reason ?? null },
    });
    return this.findById(id, user);
  }

  /**
   * Employees paid in a month at a branch: joined by the month end, not exited before it began,
   * and not suspended.
   */
  async payrollPopulation(branchId: Types.ObjectId, start: Date, end: Date): Promise<EmployeeLean[]> {
    return (await this.model
      .find({
        ...NOT_DELETED,
        branchId,
        status: { $ne: 'SUSPENDED' },
        joinDate: { $lte: end },
        $or: [{ exitDate: null }, { exitDate: { $gte: start } }],
      })
      .sort({ fullName: 1 })
      .lean()
      .exec()) as EmployeeLean[];
  }

  // ── helpers ──────────────────────────────────────────────────────────

  private assertSensitiveWrite(dto: Partial<CreateEmployeeDto>, user: AuthUser) {
    if ((dto.salary !== undefined || dto.bank !== undefined || dto.nic !== undefined) && !hasPermission(user, 'employees.viewSensitive')) {
      throw new ForbiddenException('Changing salary, bank or NIC details requires the employees.viewSensitive permission');
    }
  }

  /** Normalises the NIC and derives / checks date of birth and gender against it. */
  private identity(dto: { nic?: string | null; dateOfBirth?: string | null; gender?: 'MALE' | 'FEMALE' | null }) {
    if (!dto.nic) {
      return { nic: null, dateOfBirth: dto.dateOfBirth ? parseDateOnly(dto.dateOfBirth) : null, gender: dto.gender ?? null };
    }
    const info = parseNic(dto.nic);
    if (!info) throw new BadRequestException('Invalid NIC number');
    const derived = info.dateOfBirth ? toDateOnlyString(info.dateOfBirth) : null;
    if (dto.dateOfBirth && derived && dto.dateOfBirth !== derived) throw new BadRequestException(`Date of birth does not match the NIC (${derived})`);
    if (dto.gender && dto.gender !== info.gender) throw new BadRequestException(`Gender does not match the NIC (${info.gender})`);
    return { nic: info.normalized, dateOfBirth: info.dateOfBirth ?? (dto.dateOfBirth ? parseDateOnly(dto.dateOfBirth) : null), gender: info.gender };
  }

  private afterJoin(value: string, joinDate: Date, label: string): Date {
    const date = parseDateOnly(value);
    if (date < joinDate) throw new BadRequestException(`${label} cannot be before the join date (${toDateOnlyString(joinDate)})`);
    return date;
  }

  private async assertUnique(keys: { nic?: string | null; userId?: string | null }, excludeId?: Types.ObjectId) {
    const notSelf = excludeId ? { _id: { $ne: excludeId } } : {};
    if (keys.nic) {
      const clash = await this.model.findOne({ nic: keys.nic, ...NOT_DELETED, ...notSelf }).select('employeeNumber').lean().exec();
      if (clash) throw new ConflictException(`Another employee (${clash.employeeNumber}) has this NIC`);
    }
    if (keys.userId) {
      if (!(await this.users.exists({ _id: new Types.ObjectId(keys.userId), ...NOT_DELETED }))) throw new BadRequestException('Linked user account not found');
      const clash = await this.model.findOne({ userId: new Types.ObjectId(keys.userId), ...NOT_DELETED, ...notSelf }).select('employeeNumber').lean().exec();
      if (clash) throw new ConflictException(`That user account is already linked to ${clash.employeeNumber}`);
    }
  }
}
