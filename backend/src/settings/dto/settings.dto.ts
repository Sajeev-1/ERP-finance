import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ValidateIf,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsInt,
  IsNumber,
  ArrayMaxSize,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Trim } from '../../common/decorators/validation.decorators.js';
import { DOCUMENT_CATEGORIES } from '../../documents/document.constants.js';

export class CompanySettingsDto {
  @ApiProperty() @Trim() @IsString() @MaxLength(120) name: string;
  @ApiProperty() @Trim() @IsString() @MaxLength(160) legalName: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(60) registrationNo: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(300) address: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(40) phone: string;
  /** Empty string means "no e-mail" (the stored default). */
  @ApiPropertyOptional() @IsOptional() @Trim() @ValidateIf((o: CompanySettingsDto) => o.email !== '') @IsEmail() @MaxLength(254) email: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(120) website: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(300) receiptFooter: string;
}

export class ArrearsBucketDto {
  @ApiProperty() @Matches(/^[A-Z0-9_]{2,30}$/) code: string;
  @ApiProperty() @IsString() @MaxLength(40) label: string;
  @ApiProperty() @IsInt() @Min(0) minDpd: number;
  @ApiProperty({ nullable: true }) @IsOptional() @IsInt() @Min(0) maxDpd: number | null;
}

export class LendingSettingsDto {
  @ApiProperty({ isArray: true, enum: ['PENALTY', 'INTEREST', 'PRINCIPAL'] })
  @IsArray() @ArrayUnique() @ArrayMinSize(3) @IsIn(['PENALTY', 'INTEREST', 'PRINCIPAL'], { each: true })
  repaymentAllocationOrder: Array<'PENALTY' | 'INTEREST' | 'PRINCIPAL'>;

  @ApiProperty() @IsInt() @Min(0) @Max(60) defaultGraceDays: number;

  @ApiProperty({ type: [ArrearsBucketDto] })
  @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true }) @Type(() => ArrearsBucketDto)
  arrearsBuckets: ArrearsBucketDto[];

  @ApiProperty() @IsInt() @Min(30) @Max(365) nplThresholdDpd: number;
  @ApiProperty() @IsBoolean() requireVerifiedKycForSubmission: boolean;
}

export class RequiredDocumentsDto {
  @ApiProperty({ isArray: true, enum: DOCUMENT_CATEGORIES })
  @IsArray() @ArrayUnique() @IsIn(DOCUMENT_CATEGORIES, { each: true })
  INDIVIDUAL: string[];

  @ApiProperty({ isArray: true, enum: DOCUMENT_CATEGORIES })
  @IsArray() @ArrayUnique() @IsIn(DOCUMENT_CATEGORIES, { each: true })
  CORPORATE: string[];
}

export class KycSettingsDto {
  @ApiProperty({ type: RequiredDocumentsDto })
  @ValidateNested() @Type(() => RequiredDocumentsDto)
  requiredDocuments: RequiredDocumentsDto;
}

const GL_CODE = /^\d{3,10}$/;
export class GlMappingSettingsDto {
  @ApiProperty() @Matches(GL_CODE) loanPrincipal: string;
  @ApiProperty() @Matches(GL_CODE) interestIncome: string;
  @ApiProperty() @Matches(GL_CODE) penaltyIncome: string;
  @ApiProperty() @Matches(GL_CODE) processingFeeIncome: string;
  @ApiProperty() @Matches(GL_CODE) documentationFeeIncome: string;
  @ApiProperty() @Matches(GL_CODE) defaultCash: string;
  @ApiProperty() @Matches(GL_CODE) retainedEarnings: string;
}

export class SecuritySettingsDto {
  @ApiProperty() @IsInt() @Min(8) @Max(64) passwordMinLength: number;
  @ApiProperty() @IsInt() @Min(3) @Max(20) maxFailedLogins: number;
  @ApiProperty() @IsInt() @Min(1) @Max(1440) lockoutMinutes: number;
}

export class HolidayDto {
  @ApiProperty({ example: '2026-12-25' }) @Matches(/^\d{4}-\d{2}-\d{2}$/) date: string;
  @ApiProperty() @Trim() @IsString() @MaxLength(80) name: string;
}

export class LeaveTypeDto {
  @ApiProperty() @Matches(/^[A-Z][A-Z0-9_]{1,19}$/) code: string;
  @ApiProperty() @Trim() @IsString() @MaxLength(40) label: string;
  @ApiProperty({ description: '0 = no fixed entitlement' }) @IsNumber({ maxDecimalPlaces: 1 }) @Min(0) @Max(366) daysPerYear: number;
  @ApiProperty() @IsBoolean() paid: boolean;
}

export class HrSettingsDto {
  @ApiProperty({ isArray: true, example: [0] })
  @IsArray() @ArrayUnique() @ArrayMaxSize(6) @IsInt({ each: true }) @Min(0, { each: true }) @Max(6, { each: true })
  weeklyOffDays: number[];

  @ApiProperty({ type: [HolidayDto] })
  @IsArray() @ArrayMaxSize(200) @ValidateNested({ each: true }) @Type(() => HolidayDto)
  holidays: HolidayDto[];

  @ApiProperty({ type: [LeaveTypeDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(20) @ValidateNested({ each: true }) @Type(() => LeaveTypeDto)
  leaveTypes: LeaveTypeDto[];
}

export class ApitSlabDto {
  @ApiProperty({ nullable: true, description: 'Cumulative annual upper bound in cents; null for the last slab' })
  @IsOptional() @IsInt() @Min(0) upToCents: number | null;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) ratePct: number;
}

export class PayrollGlDto {
  @ApiProperty() @Matches(GL_CODE) salaryExpense: string;
  @ApiProperty() @Matches(GL_CODE) epfEmployerExpense: string;
  @ApiProperty() @Matches(GL_CODE) etfExpense: string;
  @ApiProperty() @Matches(GL_CODE) epfPayable: string;
  @ApiProperty() @Matches(GL_CODE) etfPayable: string;
  @ApiProperty() @Matches(GL_CODE) apitPayable: string;
  @ApiProperty() @Matches(GL_CODE) salariesPayable: string;
  @ApiProperty() @Matches(GL_CODE) staffLoans: string;
  @ApiProperty() @Matches(GL_CODE) otherDeductionsPayable: string;
}

export class PayrollSettingsDto {
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) epfEmployeePct: number;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) epfEmployerPct: number;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(100) etfEmployerPct: number;
  @ApiProperty() @IsInt() @Min(1) @Max(400) overtimeHourlyDivisor: number;
  @ApiProperty() @IsNumber({ maxDecimalPlaces: 2 }) @Min(1) @Max(5) overtimeMultiplier: number;
  @ApiProperty() @IsInt() @Min(1) @Max(31) noPayDivisor: number;

  @ApiProperty({ type: [ApitSlabDto] })
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(15) @ValidateNested({ each: true }) @Type(() => ApitSlabDto)
  apitSlabs: ApitSlabDto[];

  @ApiProperty({ type: PayrollGlDto }) @ValidateNested() @Type(() => PayrollGlDto)
  gl: PayrollGlDto;
}

export const SECTION_DTOS = {
  company: CompanySettingsDto,
  lending: LendingSettingsDto,
  kyc: KycSettingsDto,
  glMapping: GlMappingSettingsDto,
  security: SecuritySettingsDto,
  hr: HrSettingsDto,
  payroll: PayrollSettingsDto,
} as const;

