import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { AccountsService } from '../accounting/accounts.service.js';
import { JournalService } from '../accounting/journal.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { assertBranchAccess, branchFilter, hasPermission, resolveWriteBranch } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { businessToday, parseDateOnly, toDateOnlyString } from '../common/utils/dates.js';
import { sumCents } from '../common/utils/money.js';
import { SequenceService } from '../database/sequence.service.js';
import { TransactionService } from '../database/transaction.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SettingsService } from '../settings/settings.service.js';
import { AttendanceService, type MonthSummary } from './attendance.service.js';
import type { CreatePayrollRunDto, PayPayrollDto, PayrollQueryDto, PayslipAdjustmentDto } from './dto/hr.dto.js';
import { EmployeesService, type EmployeeLean } from './employees.service.js';
import { monthRange } from './hr-calendar.js';
import { monthName } from './payroll-lock.service.js';
import { calculatePayslip, type PayrollRules } from './payroll/payroll.calculator.js';
import { PayrollRun, Payslip, type PayslipAdjustment } from './schemas/payroll.schema.js';
import { maskAccountNumber } from './hr.constants.js';

type RunLean = PayrollRun & { _id: Types.ObjectId };
type PayslipLean = Payslip & { _id: Types.ObjectId };


@Injectable()
export class PayrollService {
  constructor(
    @InjectModel(PayrollRun.name) private readonly runs: Model<PayrollRun>,
    @InjectModel(Payslip.name) private readonly payslips: Model<Payslip>,
    private readonly employees: EmployeesService,
    private readonly attendance: AttendanceService,
    private readonly settings: SettingsService,
    private readonly branches: BranchesService,
    private readonly journal: JournalService,
    private readonly accounts: AccountsService,
    private readonly sequences: SequenceService,
    private readonly tx: TransactionService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ── Queries ──────────────────────────────────────────────────────────

  async list(query: PayrollQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, ...branchFilter(user, query.branchId) };
    if (query.status) filter.status = query.status;
    if (query.year) filter.year = query.year;
    const [items, total] = await Promise.all([
      this.runs
        .find(filter)
        .sort(buildSort(query.sort, ['createdAt'], { year: -1, month: -1, createdAt: -1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('branchId', 'code name')
        .populate('createdBy', 'fullName')
        .lean()
        .exec(),
      this.runs.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  async findById(id: string, user: AuthUser) {
    const run = await this.runs
      .findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED })
      .populate('branchId', 'code name')
      .populate('createdBy', 'fullName')
      .populate('submittedBy', 'fullName')
      .populate('approvedBy', 'fullName')
      .populate('paidBy', 'fullName')
      .populate('journalEntryId', 'jvNumber')
      .populate('paymentJournalEntryId', 'jvNumber')
      .lean()
      .exec();
    if (!run) throw new NotFoundException('Payroll run not found');
    assertBranchAccess(user, (run.branchId as unknown as { _id: Types.ObjectId })._id);
    const slips = await this.payslips.find({ runId: run._id, ...NOT_DELETED }).sort({ 'employee.fullName': 1 }).lean().exec();
    return { ...run, payslips: slips.map((p) => this.presentPayslip(p as PayslipLean, user)) };
  }

  async payslip(id: string, user: AuthUser) {
    const slip = await this.payslips.findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED }).lean().exec();
    if (!slip) throw new NotFoundException('Payslip not found');
    assertBranchAccess(user, slip.branchId);
    return this.withCompany(this.presentPayslip(slip as PayslipLean, user));
  }

  async employeePayslips(employeeId: string, user: AuthUser) {
    const employee = await this.employees.getRaw(employeeId, user);
    const slips = await this.payslips
      .find({ employeeId: employee._id, ...NOT_DELETED, status: { $in: ['POSTED', 'PAID'] } })
      .select('year month status grossCents totalDeductionsCents netCents runId')
      .sort({ year: -1, month: -1 })
      .limit(36)
      .lean()
      .exec();
    return slips;
  }

  /** Self-service: released payslips of the signed-in employee. */
  async ownPayslips(employee: EmployeeLean) {
    return this.payslips
      .find({ employeeId: employee._id, ...NOT_DELETED, status: { $in: ['POSTED', 'PAID'] } })
      .select('year month status grossCents totalDeductionsCents netCents')
      .sort({ year: -1, month: -1 })
      .limit(36)
      .lean()
      .exec();
  }

  async ownPayslip(employee: EmployeeLean, id: string) {
    const slip = await this.payslips.findOne({ _id: new Types.ObjectId(id), employeeId: employee._id, ...NOT_DELETED, status: { $in: ['POSTED', 'PAID'] } }).lean().exec();
    if (!slip) throw new NotFoundException('Payslip not found');
    // Self-service shows the same masked account number as the overview: payslips get printed and shared.
    return this.withCompany({ ...slip, employee: { ...slip.employee, accountNumber: maskAccountNumber(slip.employee.accountNumber) } });
  }

  // ── Lifecycle ────────────────────────────────────────────────────────

  async create(dto: CreatePayrollRunDto, user: AuthUser) {
    const branchId = resolveWriteBranch(user, dto.branchId);
    const today = businessToday();
    if (dto.year * 12 + dto.month > today.getUTCFullYear() * 12 + today.getUTCMonth() + 1) {
      throw new BadRequestException('Payroll cannot be run for a future month');
    }
    const existing = await this.runs.findOne({ ...NOT_DELETED, branchId, year: dto.year, month: dto.month }).select('runNumber').lean().exec();
    if (existing) throw new ConflictException(`${existing.runNumber} already covers ${monthName(dto.year, dto.month)} for this branch`);
    const branchCode = await this.branches.getCode(branchId);
    const run = await this.runs.create({
      runNumber: await this.sequences.nextNumber('PAY', [branchCode, dto.year], 3),
      branchId,
      year: dto.year,
      month: dto.month,
      status: 'DRAFT',
      notes: dto.notes ?? '',
      createdBy: new Types.ObjectId(user.id),
    });
    await this.audit.record({ action: 'payroll.create', entity: 'payroll-runs', entityId: String(run._id), user, branchId, metadata: { period: `${dto.year}-${dto.month}` } });
    await this.calculate(String(run._id), user);
    return this.findById(String(run._id), user);
  }

  /** (Re)builds every payslip of a draft run from current employee, attendance and leave data. */
  async calculate(id: string, user: AuthUser) {
    const run = await this.getScoped(id, user);
    this.assertStatus(run, ['DRAFT'], 'recalculated');
    const { start, end, days } = monthRange(run.year, run.month);
    const [population, rules] = await Promise.all([this.employees.payrollPopulation(run.branchId, start, end), this.settings.section('payroll')]);
    const [summaries, previous] = await Promise.all([
      this.attendance.summariesFor(population, start, end),
      this.payslips.find({ runId: run._id, ...NOT_DELETED }).select('employeeId adjustments').lean().exec(),
    ]);
    const keptAdjustments = new Map(previous.map((p) => [String(p.employeeId), p.adjustments]));
    const slips = population.map((e) => this.buildPayslip(run, e, summaries.get(String(e._id))!, keptAdjustments.get(String(e._id)) ?? [], rules, { start, end, days }));

    await this.tx.run(async (session) => {
      const included = population.map((e) => e._id);
      // Employees no longer on this branch's payroll for the month drop out of the draft.
      await this.payslips.updateMany({ runId: run._id, ...NOT_DELETED, employeeId: { $nin: included } }, { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: new Types.ObjectId(user.id) } }, { session });
      if (slips.length) {
        await this.payslips.bulkWrite(
          slips.map((s) => ({ updateOne: { filter: { runId: run._id, employeeId: s.employeeId, isDeleted: false }, update: { $set: s }, upsert: true } })),
          { session },
        );
      }
      await this.refreshTotals(run._id, session, { calculatedAt: new Date(), rejectionReason: '' });
    });
    return this.findById(id, user);
  }

  async setAdjustments(id: string, payslipId: string, adjustments: PayslipAdjustmentDto[], user: AuthUser) {
    const run = await this.getScoped(id, user);
    this.assertStatus(run, ['DRAFT'], 'adjusted');
    const slip = await this.payslips.findOne({ _id: new Types.ObjectId(payslipId), runId: run._id, ...NOT_DELETED }).lean().exec();
    if (!slip) throw new NotFoundException('Payslip not found in this run');
    const employee = await this.employees.getRaw(slip.employeeId);
    const { start, end, days } = monthRange(run.year, run.month);
    const [summaries, rules] = await Promise.all([this.attendance.summariesFor([employee], start, end), this.settings.section('payroll')]);
    const rebuilt = this.buildPayslip(
      run,
      employee,
      summaries.get(String(employee._id))!,
      adjustments.map((a) => ({ label: a.label, amountCents: a.amountCents, type: a.type, epfLiable: a.type === 'EARNING' && !!a.epfLiable })),
      rules,
      { start, end, days },
    );
    await this.tx.run(async (session) => {
      await this.payslips.updateOne({ _id: slip._id }, { $set: rebuilt }, { session });
      await this.refreshTotals(run._id, session);
    });
    await this.audit.record({ action: 'payroll.adjust', entity: 'payroll-runs', entityId: id, user, branchId: run.branchId, metadata: { employee: slip.employee.employeeNumber, adjustments: adjustments.length } });
    return this.findById(id, user);
  }

  async submit(id: string, user: AuthUser) {
    // Recalculate first so the approver sees current figures.
    await this.calculate(id, user);
    const run = await this.getScoped(id, user);
    if (!run.totals.employees) throw new BadRequestException('There is nobody to pay in this run');
    const negative = await this.payslips.countDocuments({ runId: run._id, ...NOT_DELETED, netCents: { $lt: 0 } }).exec();
    if (negative) throw new BadRequestException(`${negative} payslip${negative === 1 ? ' has' : 's have'} negative net pay; adjust them before submitting`);
    await this.transition(run, 'DRAFT', 'PENDING_APPROVAL', { submittedBy: new Types.ObjectId(user.id), submittedAt: new Date() });
    await this.audit.record({ action: 'payroll.submit', entity: 'payroll-runs', entityId: id, user, branchId: run.branchId });
    this.notifications.safely(
      this.notifications.notifyByPermission(
        'payroll.approve',
        run.branchId,
        { type: 'payroll.submitted', title: 'Payroll awaiting approval', message: `${run.runNumber} · ${monthName(run.year, run.month)}`, level: 'ACTION', link: `/hr/payroll/${id}` },
        { excludeUserIds: [user.id] },
      ),
      'payroll.submitted',
    );
    return this.findById(id, user);
  }

  async reject(id: string, reason: string, user: AuthUser) {
    const run = await this.getScoped(id, user);
    this.assertStatus(run, ['PENDING_APPROVAL'], 'rejected');
    this.assertChecker(run, user);
    await this.transition(run, 'PENDING_APPROVAL', 'DRAFT', { rejectionReason: reason, submittedBy: null, submittedAt: null });
    await this.audit.record({ action: 'payroll.reject', entity: 'payroll-runs', entityId: id, user, branchId: run.branchId, metadata: { reason } });
    this.notifications.safely(
      this.notifications.notifyUsers([run.submittedBy, run.createdBy], { type: 'payroll.rejected', title: 'Payroll returned for correction', message: `${run.runNumber}: ${reason}`, level: 'WARNING', link: `/hr/payroll/${id}` }),
      'payroll.rejected',
    );
    return this.findById(id, user);
  }

  /** Approves the run and posts the salary accrual journal in one transaction. */
  async approve(id: string, user: AuthUser) {
    const run = await this.getScoped(id, user);
    this.assertStatus(run, ['PENDING_APPROVAL'], 'approved');
    this.assertChecker(run, user);
    const { gl } = await this.settings.section('payroll');
    const t = run.totals;
    const { end } = monthRange(run.year, run.month);
    const today = businessToday();
    const date = end < today ? end : today;
    await this.tx.run(async (session) => {
      const entry = await this.journal.post(
        {
          date,
          branchId: run.branchId,
          source: 'PAYROLL',
          sourceRef: { type: 'PAYROLL_RUN', id: run._id, number: run.runNumber },
          narration: `Payroll ${monthName(run.year, run.month)} (${run.runNumber})`,
          lines: [
            { accountCode: gl.salaryExpense, debitCents: t.grossCents, description: 'Gross salaries' },
            { accountCode: gl.epfEmployerExpense, debitCents: t.epfEmployerCents, description: 'EPF employer contribution' },
            { accountCode: gl.etfExpense, debitCents: t.etfCents, description: 'ETF contribution' },
            { accountCode: gl.epfPayable, creditCents: t.epfEmployeeCents + t.epfEmployerCents, description: 'EPF payable (employee + employer)' },
            { accountCode: gl.etfPayable, creditCents: t.etfCents, description: 'ETF payable' },
            { accountCode: gl.apitPayable, creditCents: t.apitCents, description: 'APIT withheld' },
            { accountCode: gl.staffLoans, creditCents: t.staffLoanCents, description: 'Staff loan recoveries' },
            { accountCode: gl.otherDeductionsPayable, creditCents: t.otherDeductionsCents, description: 'Other payroll deductions' },
            { accountCode: gl.salariesPayable, creditCents: t.netCents, description: 'Net salaries payable' },
          ],
        },
        user,
        session,
      );
      await this.transition(run, 'PENDING_APPROVAL', 'POSTED', { approvedBy: new Types.ObjectId(user.id), postedAt: new Date(), journalEntryId: entry._id }, session);
      await this.payslips.updateMany({ runId: run._id, ...NOT_DELETED }, { $set: { status: 'POSTED' } }, { session });
      await this.audit.record({ action: 'payroll.approve', entity: 'payroll-runs', entityId: id, user, branchId: run.branchId, metadata: { jvNumber: entry.jvNumber, netCents: t.netCents } }, session);
    });
    this.notifyEmployees(run, 'is ready');
    this.notifications.safely(
      this.notifications.notifyUsers([run.createdBy, run.submittedBy].filter((u) => u && String(u) !== user.id), { type: 'payroll.posted', title: 'Payroll approved and posted', message: run.runNumber, level: 'SUCCESS', link: `/hr/payroll/${id}` }),
      'payroll.posted',
    );
    return this.findById(id, user);
  }

  /** Records the salary payment from a cash or bank account. */
  async pay(id: string, dto: PayPayrollDto, user: AuthUser) {
    const run = await this.getScoped(id, user);
    this.assertStatus(run, ['POSTED'], 'paid');
    const { gl } = await this.settings.section('payroll');
    const account = (await this.accounts.postableByCodes([dto.accountCode])).get(dto.accountCode)!;
    if (!account.isCashOrBank) throw new BadRequestException(`${account.code} ${account.name} is not a cash or bank account`);
    const paidOn = dto.paidOn ? parseDateOnly(dto.paidOn) : businessToday();
    if (paidOn > businessToday()) throw new BadRequestException('The payment date cannot be in the future');
    if (run.postedAt && toDateOnlyString(paidOn) < toDateOnlyString(monthRange(run.year, run.month).start)) {
      throw new BadRequestException('The payment date is before the payroll month');
    }
    await this.tx.run(async (session) => {
      const entry = await this.journal.post(
        {
          date: paidOn,
          branchId: run.branchId,
          source: 'PAYROLL_PAYMENT',
          sourceRef: { type: 'PAYROLL_RUN', id: run._id, number: run.runNumber },
          narration: `Salary payment ${monthName(run.year, run.month)} (${run.runNumber})`,
          lines: [
            { accountCode: gl.salariesPayable, debitCents: run.totals.netCents, description: 'Net salaries paid' },
            { accountCode: account.code, creditCents: run.totals.netCents, description: 'Salary payment' },
          ],
        },
        user,
        session,
      );
      await this.transition(run, 'POSTED', 'PAID', { paidBy: new Types.ObjectId(user.id), paidOn, paymentAccountCode: account.code, paymentJournalEntryId: entry._id }, session);
      await this.payslips.updateMany({ runId: run._id, ...NOT_DELETED }, { $set: { status: 'PAID' } }, { session });
      await this.audit.record({ action: 'payroll.pay', entity: 'payroll-runs', entityId: id, user, branchId: run.branchId, metadata: { jvNumber: entry.jvNumber, account: account.code } }, session);
    });
    return this.findById(id, user);
  }

  /** Drafts and runs awaiting approval can be cancelled (soft-deleted); posted runs cannot. */
  async cancel(id: string, user: AuthUser) {
    const run = await this.getScoped(id, user);
    this.assertStatus(run, ['DRAFT', 'PENDING_APPROVAL'], 'cancelled');
    const stamp = { isDeleted: true, deletedAt: new Date(), deletedBy: new Types.ObjectId(user.id) };
    await this.tx.run(async (session) => {
      await this.transition(run, run.status, 'CANCELLED', stamp, session);
      await this.payslips.updateMany({ runId: run._id, ...NOT_DELETED }, { $set: { ...stamp, status: 'CANCELLED' } }, { session });
    });
    await this.audit.record({ action: 'payroll.cancel', entity: 'payroll-runs', entityId: id, user, branchId: run.branchId });
    return { cancelled: true, runNumber: run.runNumber };
  }

  // ── Exports ──────────────────────────────────────────────────────────

  async exportRows(id: string, user: AuthUser, kind: 'register' | 'bank') {
    if (kind === 'bank' && !hasPermission(user, 'payroll.approve') && !hasPermission(user, 'employees.viewSensitive')) {
      throw new ForbiddenException('The bank transfer list requires payroll.approve or employees.viewSensitive');
    }
    const run = await this.getScoped(id, user);
    const slips = (await this.payslips.find({ runId: run._id, ...NOT_DELETED }).sort({ 'employee.fullName': 1 }).lean().exec()) as PayslipLean[];
    return { run, slips };
  }

  // ── helpers ──────────────────────────────────────────────────────────

  private buildPayslip(run: RunLean, e: EmployeeLean, summary: MonthSummary, adjustments: PayslipAdjustment[], rules: PayrollRules, month: { start: Date; end: Date; days: number }) {
    const from = e.joinDate > month.start ? e.joinDate : month.start;
    const to = e.exitDate && e.exitDate < month.end ? e.exitDate : month.end;
    const payableDays = Math.max(0, Math.round((to.getTime() - from.getTime()) / 86_400_000) + 1);
    const figures = calculatePayslip(
      {
        basicCents: e.salary.basicCents,
        allowances: e.salary.allowances.map((a) => ({ name: a.name, amountCents: a.amountCents, epfLiable: a.epfLiable })),
        deductions: e.salary.deductions.map((d) => ({ name: d.name, amountCents: d.amountCents, kind: d.kind })),
        adjustments: adjustments.map((a) => ({ label: a.label, amountCents: a.amountCents, type: a.type, epfLiable: a.epfLiable })),
        overtimeHours: summary.overtimeHours,
        noPayDays: summary.noPayDays,
        payableDays,
        daysInMonth: month.days,
        epfEligible: e.epfEligible,
      },
      rules,
    );
    return {
      runId: run._id,
      employeeId: e._id,
      branchId: run.branchId,
      year: run.year,
      month: run.month,
      status: run.status,
      isDeleted: false,
      employee: {
        employeeNumber: e.employeeNumber,
        fullName: e.fullName,
        designation: e.designation,
        department: e.department,
        epfNumber: e.epfNumber ?? null,
        bankName: e.bank?.bankName ?? '',
        bankBranch: e.bank?.branchName ?? '',
        accountNumber: e.bank?.accountNumber ?? '',
        accountName: e.bank?.accountName ?? '',
      },
      payableDays,
      daysInMonth: month.days,
      overtimeHours: summary.overtimeHours,
      noPayDays: summary.noPayDays,
      epfEligible: e.epfEligible,
      adjustments: adjustments.map((a) => ({ label: a.label, amountCents: a.amountCents, type: a.type, epfLiable: a.epfLiable })),
      ...figures,
      warnings: [...figures.warnings, ...(e.bank?.accountNumber ? [] : ['No bank account on file'])],
    };
  }

  private async refreshTotals(runId: Types.ObjectId, session: ClientSession, extra: Record<string, unknown> = {}) {
    const slips = await this.payslips.find({ runId, ...NOT_DELETED }).session(session).lean().exec();
    const sum = (k: keyof Payslip) => sumCents(slips.map((s) => s[k] as number));
    const totals = {
      employees: slips.length,
      grossCents: sum('grossCents'),
      epfEmployeeCents: sum('epfEmployeeCents'),
      epfEmployerCents: sum('epfEmployerCents'),
      etfCents: sum('etfCents'),
      apitCents: sum('apitCents'),
      staffLoanCents: sum('staffLoanCents'),
      otherDeductionsCents: sum('otherDeductionsCents'),
      netCents: sum('netCents'),
      warnings: slips.filter((s) => s.warnings.length).length,
    };
    await this.runs.updateOne({ _id: runId }, { $set: { totals, ...extra } }, { session });
  }

  private async transition(run: RunLean, from: PayrollRun['status'], to: PayrollRun['status'], set: Record<string, unknown>, session?: ClientSession) {
    const res = await this.runs.updateOne({ _id: run._id, status: from }, { $set: { status: to, ...set } }, { session });
    if (res.modifiedCount !== 1) throw new ConflictException('The payroll run changed meanwhile; reload and try again');
  }

  private assertStatus(run: RunLean, allowed: Array<PayrollRun['status']>, action: string) {
    if (!allowed.includes(run.status)) throw new BadRequestException(`A ${run.status.toLowerCase().replace('_', ' ')} payroll run cannot be ${action}`);
  }

  /** Maker-checker: whoever prepared or submitted the run cannot approve or reject it. */
  private assertChecker(run: RunLean, user: AuthUser) {
    if (String(run.createdBy ?? '') === user.id || String(run.submittedBy ?? '') === user.id) {
      throw new ForbiddenException('Another user must approve a payroll run you prepared or submitted');
    }
  }

  private async getScoped(id: string, user: AuthUser): Promise<RunLean> {
    const run = await this.runs.findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED }).lean().exec();
    if (!run) throw new NotFoundException('Payroll run not found');
    assertBranchAccess(user, run.branchId);
    return run as RunLean;
  }

  /** Bank account numbers are masked unless the user may see employee bank details or pays salaries. */
  private presentPayslip(p: PayslipLean, user: AuthUser) {
    if (hasPermission(user, 'employees.viewSensitive') || hasPermission(user, 'payroll.approve')) return p;
    return { ...p, employee: { ...p.employee, accountNumber: maskAccountNumber(p.employee.accountNumber) } };
  }

  private async withCompany<T extends object>(slip: T) {
    const { company } = await this.settings.publicSettings();
    return { ...slip, company: { name: company.legalName || company.name, address: company.address } };
  }

  private notifyEmployees(run: RunLean, verb: string) {
    this.notifications.safely(
      (async () => {
        const ids = await this.payslips.find({ runId: run._id, ...NOT_DELETED }).distinct('employeeId').exec();
        const users = await this.employees.linkedUsers(ids as Types.ObjectId[]);
        await this.notifications.notifyUsers(users, { type: 'payslip.ready', title: `Your payslip for ${monthName(run.year, run.month)} ${verb}`, level: 'INFO', link: '/me' });
      })(),
      'payslip.ready',
    );
  }
}
