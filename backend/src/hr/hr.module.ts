import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { UsersModule } from '../users/users.module.js';
import { AttendanceService } from './attendance.service.js';
import { EmployeesService } from './employees.service.js';
import { AttendanceController, EmployeesController, LeaveController, MyHrController, PayrollController } from './hr.controller.js';
import { LeaveService } from './leave.service.js';
import { PayrollLockService } from './payroll-lock.service.js';
import { PayrollService } from './payroll.service.js';
import { AttendanceRecord, AttendanceRecordSchema } from './schemas/attendance-record.schema.js';
import { Employee, EmployeeSchema } from './schemas/employee.schema.js';
import { LeaveRequest, LeaveRequestSchema } from './schemas/leave-request.schema.js';
import { PayrollRun, PayrollRunSchema, Payslip, PayslipSchema } from './schemas/payroll.schema.js';

/** Phase 2: employees, attendance, leave and payroll. */
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Employee.name, schema: EmployeeSchema },
      { name: LeaveRequest.name, schema: LeaveRequestSchema },
      { name: AttendanceRecord.name, schema: AttendanceRecordSchema },
      { name: PayrollRun.name, schema: PayrollRunSchema },
      { name: Payslip.name, schema: PayslipSchema },
    ]),
    UsersModule,
  ],
  controllers: [EmployeesController, LeaveController, AttendanceController, PayrollController, MyHrController],
  providers: [EmployeesService, LeaveService, AttendanceService, PayrollService, PayrollLockService],
  exports: [EmployeesService, LeaveService],
})
export class HrModule {}
