import { Body, Controller, Get, HttpCode, Param, Patch, Post, Put, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { businessToday } from '../common/utils/dates.js';
import { toCsv } from '../common/utils/csv.js';
import { SettingsService } from '../settings/settings.service.js';
import { AttendanceService } from './attendance.service.js';
import {
  AttendanceDayQueryDto,
  AttendanceMonthQueryDto,
  CreateEmployeeDto,
  CreateLeaveRequestDto,
  CreatePayrollRunDto,
  EmployeeQueryDto,
  LeaveBalanceQueryDto,
  LeaveDecisionDto,
  LeaveQueryDto,
  MyLeaveRequestDto,
  PayPayrollDto,
  PayrollQueryDto,
  RejectPayrollDto,
  SaveAttendanceDto,
  SetAdjustmentsDto,
  SetEmployeeStatusDto,
  UpdateEmployeeDto,
} from './dto/hr.dto.js';
import { EmployeesService } from './employees.service.js';
import { LeaveService } from './leave.service.js';
import { monthName } from './payroll-lock.service.js';
import { PayrollService } from './payroll.service.js';
import { maskAccountNumber } from './hr.constants.js';

const rupees = (cents: number) => (cents / 100).toFixed(2);
const csvFile = (csv: string, name: string) => new StreamableFile(Buffer.from(csv, 'utf8'), { type: 'text/csv; charset=utf-8', disposition: `attachment; filename="${name}.csv"` });

@ApiTags('HR — employees')
@ApiBearerAuth()
@Controller('hr/employees')
export class EmployeesController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly leave: LeaveService,
    private readonly payroll: PayrollService,
  ) {}

  @Get()
  @RequirePermissions('employees.read')
  list(@Query() query: EmployeeQueryDto, @CurrentUser() user: AuthUser) {
    return this.employees.list(query, user);
  }

  @Get('lookup')
  @ApiQuery({ name: 'branchId', required: false })
  @ApiQuery({ name: 'search', required: false })
  @RequirePermissions('employees.read')
  lookup(@CurrentUser() user: AuthUser, @Query('branchId') branchId?: string, @Query('search') search?: string) {
    return this.employees.lookup(user, { branchId: branchId || undefined, search: search?.slice(0, 60) || undefined });
  }

  @Get('departments')
  @RequirePermissions('employees.read')
  departments(@CurrentUser() user: AuthUser) {
    return this.employees.departments(user);
  }

  @Get(':id')
  @RequirePermissions('employees.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.employees.findById(id, user);
  }

  @Get(':id/leave-balances')
  @RequirePermissions('employees.read', 'leave.read')
  async balances(@Param('id', ParseObjectIdPipe) id: string, @Query() q: LeaveBalanceQueryDto, @CurrentUser() user: AuthUser) {
    const employee = await this.employees.getRaw(id, user);
    return this.leave.balances(employee, q.year ?? businessToday().getUTCFullYear());
  }

  @Get(':id/payslips')
  @RequirePermissions('employees.read', 'payroll.read')
  payslips(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.payroll.employeePayslips(id, user);
  }

  @Post()
  @SkipAudit()
  @RequirePermissions('employees.manage', 'employees.viewSensitive')
  create(@Body() dto: CreateEmployeeDto, @CurrentUser() user: AuthUser) {
    return this.employees.create(dto, user);
  }

  @Patch(':id')
  @SkipAudit()
  @RequirePermissions('employees.manage')
  update(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateEmployeeDto, @CurrentUser() user: AuthUser) {
    return this.employees.update(id, dto, user);
  }

  @Post(':id/status')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('employees.manage')
  setStatus(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: SetEmployeeStatusDto, @CurrentUser() user: AuthUser) {
    return this.employees.setStatus(id, dto, user);
  }
}

@ApiTags('HR — leave')
@ApiBearerAuth()
@Controller('hr/leave')
export class LeaveController {
  constructor(
    private readonly leave: LeaveService,
    private readonly settings: SettingsService,
  ) {}

  /** Leave types and the working calendar, for any signed-in user (leave forms, self-service). */
  @Get('types')
  async types() {
    const hr = await this.settings.section('hr');
    return { leaveTypes: hr.leaveTypes, weeklyOffDays: hr.weeklyOffDays, holidays: hr.holidays };
  }

  @Get()
  @RequirePermissions('leave.read')
  list(@Query() query: LeaveQueryDto, @CurrentUser() user: AuthUser) {
    return this.leave.list(query, user);
  }

  @Get('pending-count')
  @RequirePermissions('leave.read')
  async pending(@CurrentUser() user: AuthUser) {
    return { count: await this.leave.pendingCount(user) };
  }

  @Post()
  @SkipAudit()
  @RequirePermissions('leave.manage')
  create(@Body() dto: CreateLeaveRequestDto, @CurrentUser() user: AuthUser) {
    return this.leave.request(dto, user, { self: false });
  }

  @Post(':id/approve')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('leave.approve')
  approve(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: LeaveDecisionDto, @CurrentUser() user: AuthUser) {
    return this.leave.approve(id, dto.note, user);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('leave.approve')
  reject(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: LeaveDecisionDto, @CurrentUser() user: AuthUser) {
    return this.leave.reject(id, dto.note, user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('leave.read')
  cancel(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.leave.cancel(id, user, { self: false });
  }
}

@ApiTags('HR — attendance')
@ApiBearerAuth()
@Controller('hr/attendance')
export class AttendanceController {
  constructor(private readonly attendance: AttendanceService) {}

  @Get('day')
  @RequirePermissions('attendance.read')
  day(@Query() query: AttendanceDayQueryDto, @CurrentUser() user: AuthUser) {
    return this.attendance.day(query, user);
  }

  @Put('day')
  @SkipAudit()
  @RequirePermissions('attendance.manage')
  save(@Body() dto: SaveAttendanceDto, @CurrentUser() user: AuthUser) {
    return this.attendance.save(dto, user);
  }

  @Get('month')
  @RequirePermissions('attendance.read')
  month(@Query() query: AttendanceMonthQueryDto, @CurrentUser() user: AuthUser) {
    return this.attendance.month(query, user);
  }
}

@ApiTags('Payroll')
@ApiBearerAuth()
@Controller('hr/payroll')
export class PayrollController {
  constructor(private readonly payroll: PayrollService) {}

  @Get()
  @RequirePermissions('payroll.read')
  list(@Query() query: PayrollQueryDto, @CurrentUser() user: AuthUser) {
    return this.payroll.list(query, user);
  }

  @Get('payslips/:id')
  @RequirePermissions('payroll.read')
  payslip(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.payroll.payslip(id, user);
  }

  @Get(':id')
  @RequirePermissions('payroll.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.payroll.findById(id, user);
  }

  @Get(':id/register.csv')
  @RequirePermissions('payroll.read')
  async register(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    const { run, slips } = await this.payroll.exportRows(id, user, 'register');
    const csv = toCsv(slips, [
      { header: 'Employee No', value: (s) => s.employee.employeeNumber },
      { header: 'Name', value: (s) => s.employee.fullName },
      { header: 'Designation', value: (s) => s.employee.designation },
      { header: 'EPF No', value: (s) => s.employee.epfNumber ?? '' },
      { header: 'Days paid', value: (s) => `${s.payableDays}/${s.daysInMonth}` },
      { header: 'Basic', value: (s) => rupees(s.basicCents) },
      { header: 'Allowances', value: (s) => rupees(s.allowances.reduce((t, a) => t + a.amountCents, 0)) },
      { header: 'OT hours', value: (s) => s.overtimeHours },
      { header: 'Overtime', value: (s) => rupees(s.overtimeCents) },
      { header: 'No-pay days', value: (s) => s.noPayDays },
      { header: 'No-pay', value: (s) => rupees(s.noPayCents) },
      { header: 'Other earnings', value: (s) => rupees(s.earningAdjustmentsCents) },
      { header: 'Gross', value: (s) => rupees(s.grossCents) },
      { header: 'EPF employee', value: (s) => rupees(s.epfEmployeeCents) },
      { header: 'APIT', value: (s) => rupees(s.apitCents) },
      { header: 'Staff loans', value: (s) => rupees(s.staffLoanCents) },
      { header: 'Other deductions', value: (s) => rupees(s.otherDeductionsCents) },
      { header: 'Net pay', value: (s) => rupees(s.netCents) },
      { header: 'EPF employer', value: (s) => rupees(s.epfEmployerCents) },
      { header: 'ETF', value: (s) => rupees(s.etfCents) },
    ]);
    return csvFile(csv, `${run.runNumber}-register`);
  }

  @Get(':id/bank-transfer.csv')
  @RequirePermissions('payroll.read')
  async bankTransfer(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    const { run, slips } = await this.payroll.exportRows(id, user, 'bank');
    const csv = toCsv(slips, [
      { header: 'Employee No', value: (s) => s.employee.employeeNumber },
      { header: 'Name', value: (s) => s.employee.fullName },
      { header: 'Bank', value: (s) => s.employee.bankName },
      { header: 'Bank branch', value: (s) => s.employee.bankBranch },
      { header: 'Account number', value: (s) => s.employee.accountNumber },
      { header: 'Account name', value: (s) => s.employee.accountName || s.employee.fullName },
      { header: 'Amount', value: (s) => rupees(s.netCents) },
      { header: 'Reference', value: () => `Salary ${monthName(run.year, run.month)}` },
    ]);
    return csvFile(csv, `${run.runNumber}-bank-transfer`);
  }

  @Post()
  @SkipAudit()
  @RequirePermissions('payroll.process')
  create(@Body() dto: CreatePayrollRunDto, @CurrentUser() user: AuthUser) {
    return this.payroll.create(dto, user);
  }

  @Post(':id/calculate')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('payroll.process')
  calculate(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.payroll.calculate(id, user);
  }

  @Put(':id/payslips/:payslipId/adjustments')
  @SkipAudit()
  @RequirePermissions('payroll.process')
  adjust(@Param('id', ParseObjectIdPipe) id: string, @Param('payslipId', ParseObjectIdPipe) payslipId: string, @Body() dto: SetAdjustmentsDto, @CurrentUser() user: AuthUser) {
    return this.payroll.setAdjustments(id, payslipId, dto.adjustments, user);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('payroll.process')
  submit(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.payroll.submit(id, user);
  }

  @Post(':id/reject')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('payroll.approve')
  reject(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: RejectPayrollDto, @CurrentUser() user: AuthUser) {
    return this.payroll.reject(id, dto.reason, user);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('payroll.approve')
  approve(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.payroll.approve(id, user);
  }

  @Post(':id/pay')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('payroll.approve')
  pay(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: PayPayrollDto, @CurrentUser() user: AuthUser) {
    return this.payroll.pay(id, dto, user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('payroll.process')
  cancel(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.payroll.cancel(id, user);
  }
}

/** Self-service for any signed-in user whose account is linked to an employee record. */
@ApiTags('HR — self-service')
@ApiBearerAuth()
@Controller('me/hr')
export class MyHrController {
  constructor(
    private readonly employees: EmployeesService,
    private readonly leave: LeaveService,
    private readonly payroll: PayrollService,
  ) {}

  @Get()
  async overview(@CurrentUser() user: AuthUser) {
    const employee = await this.employees.findByUser(user.id);
    if (!employee) return { linked: false };
    const year = businessToday().getUTCFullYear();
    const [balances, requests, payslips] = await Promise.all([this.leave.balances(employee, year), this.leave.listOwn(user), this.payroll.ownPayslips(employee)]);
    const { salary: _salary, bank, ...profile } = employee;
    return {
      linked: true,
      year,
      employee: { ...profile, bank: { bankName: bank?.bankName ?? '', accountNumber: maskAccountNumber(bank?.accountNumber) } },
      balances,
      requests,
      payslips,
    };
  }

  @Post('leave')
  @SkipAudit()
  requestLeave(@Body() dto: MyLeaveRequestDto, @CurrentUser() user: AuthUser) {
    return this.leave.request({ ...dto, employeeId: '' }, user, { self: true });
  }

  @Post('leave/:id/cancel')
  @HttpCode(200)
  @SkipAudit()
  cancelLeave(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.leave.cancel(id, user, { self: true });
  }

  @Get('payslips/:id')
  async payslip(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.payroll.ownPayslip(await this.leave.selfEmployee(user), id);
  }
}
