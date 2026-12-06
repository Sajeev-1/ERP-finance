import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
  ValidateIf,
} from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { IsCents, IsDateOnly, IsNic, IsSriLankanMobile, Trim, UpperTrim } from '../../common/decorators/validation.decorators.js';
import { TITLES } from '../../customers/customer.constants.js';
import {
  ADJUSTMENT_TYPES,
  ATTENDANCE_STATUSES,
  DEDUCTION_KINDS,
  EMPLOYEE_STATUSES,
  EMPLOYMENT_TYPES,
  LEAVE_STATUSES,
  PAYROLL_STATUSES,
} from '../hr.constants.js';

const toBool = ({ value }: { value: unknown }) => (value === 'true' ? true : value === 'false' ? false : value);
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

// ── Employees ──────────────────────────────────────────────────────────

export class AllowanceDto {
  @ApiProperty() @Trim() @IsString() @MinLength(2) @MaxLength(60) name: string;
  @ApiProperty() @IsCents({ min: 1 }) amountCents: number;
  @ApiProperty() @IsBoolean() epfLiable: boolean;
}

export class DeductionDto {
  @ApiProperty() @Trim() @IsString() @MinLength(2) @MaxLength(60) name: string;
  @ApiProperty() @IsCents({ min: 1 }) amountCents: number;
  @ApiProperty({ enum: DEDUCTION_KINDS }) @IsIn(DEDUCTION_KINDS) kind: (typeof DEDUCTION_KINDS)[number];
}

export class SalaryDto {
  @ApiProperty() @IsCents({ min: 1 }) basicCents: number;
  @ApiProperty({ type: [AllowanceDto] }) @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => AllowanceDto) allowances: AllowanceDto[];
  @ApiProperty({ type: [DeductionDto] }) @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => DeductionDto) deductions: DeductionDto[];
}

export class BankDto {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(80) bankName?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(80) branchName?: string;
  /** Empty clears the account (the stored default); otherwise 4–24 digits or dashes. */
  @ApiPropertyOptional() @IsOptional() @Trim() @ValidateIf((o: BankDto) => o.accountNumber !== '') @Matches(/^[0-9-]{4,24}$/, { message: 'accountNumber must be 4–24 digits' }) accountNumber?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(120) accountName?: string;
}

export class CreateEmployeeDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional({ nullable: true }) @IsOptional() @IsMongoId() userId?: string | null;
  @ApiPropertyOptional({ enum: TITLES }) @IsOptional() @IsIn(TITLES) title?: string | null;
  @ApiProperty() @Trim() @IsString() @MinLength(3) @MaxLength(200) fullName: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(120) nameWithInitials?: string | null;
  @ApiPropertyOptional() @IsOptional() @UpperTrim() @IsNic() nic?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() dateOfBirth?: string | null;
  @ApiPropertyOptional({ enum: ['MALE', 'FEMALE'] }) @IsOptional() @IsIn(['MALE', 'FEMALE']) gender?: 'MALE' | 'FEMALE' | null;
  @ApiProperty() @Trim() @IsSriLankanMobile() mobile: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsEmail() email?: string | null;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(300) address?: string | null;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(80) department?: string | null;
  @ApiProperty() @Trim() @IsString() @MinLength(2) @MaxLength(80) designation: string;
  @ApiProperty({ enum: EMPLOYMENT_TYPES }) @IsIn(EMPLOYMENT_TYPES) employmentType: (typeof EMPLOYMENT_TYPES)[number];
  @ApiProperty({ example: '2026-01-05' }) @IsDateOnly() joinDate: string;
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() confirmationDate?: string | null;

  @ApiProperty() @IsBoolean() epfEligible: boolean;
  @ApiPropertyOptional() @IsOptional() @Trim() @Matches(/^[A-Za-z0-9/-]{1,20}$/, { message: 'epfNumber must be 1–20 letters or digits' }) epfNumber?: string | null;
  @ApiProperty({ type: SalaryDto }) @ValidateNested() @Type(() => SalaryDto) salary: SalaryDto;
  @ApiPropertyOptional({ type: BankDto }) @IsOptional() @ValidateNested() @Type(() => BankDto) bank?: BankDto;
}

/** Status changes go through their own endpoint; salary and bank need employees.viewSensitive. */
export class UpdateEmployeeDto extends PartialType(CreateEmployeeDto) {}

export class SetEmployeeStatusDto {
  @ApiProperty({ enum: EMPLOYEE_STATUSES }) @IsIn(EMPLOYEE_STATUSES) status: (typeof EMPLOYEE_STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() exitDate?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500) reason?: string;
}

export class EmployeeQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional({ enum: EMPLOYEE_STATUSES }) @IsOptional() @IsIn(EMPLOYEE_STATUSES) status?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(80) department?: string;
  @ApiPropertyOptional({ enum: EMPLOYMENT_TYPES }) @IsOptional() @IsIn(EMPLOYMENT_TYPES) employmentType?: string;
}

// ── Leave ──────────────────────────────────────────────────────────────

export class CreateLeaveRequestDto {
  @ApiProperty() @IsMongoId() employeeId: string;
  @ApiProperty() @Matches(/^[A-Z][A-Z0-9_]{1,19}$/) leaveType: string;
  @ApiProperty() @IsDateOnly() fromDate: string;
  @ApiProperty() @IsDateOnly() toDate: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() halfDay?: boolean;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500) reason?: string;
}

/** Self-service: the employee is the signed-in user. */
export class MyLeaveRequestDto {
  @ApiProperty() @Matches(/^[A-Z][A-Z0-9_]{1,19}$/) leaveType: string;
  @ApiProperty() @IsDateOnly() fromDate: string;
  @ApiProperty() @IsDateOnly() toDate: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() halfDay?: boolean;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500) reason?: string;
}

export class LeaveDecisionDto {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500) note?: string;
}

export class LeaveQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() employeeId?: string;
  @ApiPropertyOptional({ enum: LEAVE_STATUSES }) @IsOptional() @IsIn(LEAVE_STATUSES) status?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(/^[A-Z][A-Z0-9_]{1,19}$/) leaveType?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() from?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() to?: string;
}

export class LeaveBalanceQueryDto {
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year?: number;
}

// ── Attendance ─────────────────────────────────────────────────────────

export class AttendanceDayQueryDto {
  @ApiProperty() @IsDateOnly() date: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
}

export class AttendanceEntryDto {
  @ApiProperty() @IsMongoId() employeeId: string;
  @ApiProperty({ enum: ATTENDANCE_STATUSES }) @IsIn(ATTENDANCE_STATUSES) status: (typeof ATTENDANCE_STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @Matches(TIME, { message: 'checkIn must be HH:mm' }) checkIn?: string | null;
  @ApiPropertyOptional() @IsOptional() @Matches(TIME, { message: 'checkOut must be HH:mm' }) checkOut?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(16) overtimeHours?: number;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(200) remarks?: string;
}

export class SaveAttendanceDto {
  @ApiProperty() @IsDateOnly() date: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiProperty({ type: [AttendanceEntryDto] })
  @IsArray() @ArrayMaxSize(500) @ValidateNested({ each: true }) @Type(() => AttendanceEntryDto)
  entries: AttendanceEntryDto[];
}

export class AttendanceMonthQueryDto {
  @ApiProperty({ example: 2026 }) @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year: number;
  @ApiProperty({ example: 12 }) @Type(() => Number) @IsInt() @Min(1) @Max(12) month: number;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
}

// ── Payroll ────────────────────────────────────────────────────────────

export class CreatePayrollRunDto {
  @ApiProperty() @IsInt() @Min(2000) @Max(2100) year: number;
  @ApiProperty() @IsInt() @Min(1) @Max(12) month: number;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500) notes?: string;
}

export class PayrollQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional({ enum: PAYROLL_STATUSES }) @IsOptional() @IsIn(PAYROLL_STATUSES) status?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(2000) @Max(2100) year?: number;
}

export class PayslipAdjustmentDto {
  @ApiProperty() @Trim() @IsString() @MinLength(2) @MaxLength(60) label: string;
  @ApiProperty() @IsCents({ min: 1 }) amountCents: number;
  @ApiProperty({ enum: ADJUSTMENT_TYPES }) @IsIn(ADJUSTMENT_TYPES) type: (typeof ADJUSTMENT_TYPES)[number];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() epfLiable?: boolean;
}

export class SetAdjustmentsDto {
  @ApiProperty({ type: [PayslipAdjustmentDto] })
  @IsArray() @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => PayslipAdjustmentDto)
  adjustments: PayslipAdjustmentDto[];
}

export class RejectPayrollDto {
  @ApiProperty() @Trim() @IsString() @MinLength(3) @MaxLength(500) reason: string;
}

export class PayPayrollDto {
  @ApiProperty({ description: 'Cash or bank GL account the salaries are paid from' }) @Matches(/^\d{3,10}$/) accountCode: string;
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() paidOn?: string;
}

export class PayslipQueryDto {
  @ApiPropertyOptional() @IsOptional() @Transform(toBool) @IsBoolean() warningsOnly?: boolean;
}
