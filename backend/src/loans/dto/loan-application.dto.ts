import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsMongoId, IsNumber, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { IsCents, IsDateOnly, Trim } from '../../common/decorators/validation.decorators.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { INTEREST_METHODS, REPAYMENT_FREQUENCIES } from '../engine/lending.types.js';
import { APPLICATION_STATUSES, COLLATERAL_TYPES } from '../schemas/loan-application.schema.js';

export class GuarantorDto {
  @ApiProperty() @IsMongoId() customerId: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(60) relationship?: string;
}

export class CollateralDto {
  @ApiProperty({ enum: COLLATERAL_TYPES }) @IsIn(COLLATERAL_TYPES) type: string;
  @ApiProperty() @Trim() @IsString() @MaxLength(300) description: string;
  @ApiPropertyOptional() @IsOptional() @IsCents() valueCents?: number;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(100) reference?: string;
}

export class CreateLoanApplicationDto {
  @ApiProperty() @IsMongoId() customerId: string;
  @ApiProperty() @IsMongoId() productId: string;
  @ApiProperty({ description: 'Cents' }) @IsCents({ min: 1 }) requestedAmountCents: number;
  @ApiProperty({ description: 'Number of installments' }) @IsInt() @Min(1) @Max(520) tenure: number;
  @ApiProperty() @Trim() @IsString() @MaxLength(500) purpose: string;
  @ApiPropertyOptional({ type: [GuarantorDto] }) @IsOptional() @IsArray() @ArrayMaxSize(5) @ValidateNested({ each: true }) @Type(() => GuarantorDto) guarantors?: GuarantorDto[];
  @ApiPropertyOptional({ type: [CollateralDto] }) @IsOptional() @IsArray() @ArrayMaxSize(10) @ValidateNested({ each: true }) @Type(() => CollateralDto) collateral?: CollateralDto[];
  @ApiPropertyOptional() @IsOptional() @IsMongoId() loanOfficerId?: string;
}

export class UpdateLoanApplicationDto extends PartialType(OmitType(CreateLoanApplicationDto, ['customerId'] as const)) {}

export class LoanApplicationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional({ description: 'Comma-separated statuses', example: 'SUBMITTED,UNDER_REVIEW' })
  @IsOptional()
  @Transform(({ value }) => (typeof value === 'string' ? value.split(',').filter(Boolean) : value))
  @IsIn(APPLICATION_STATUSES, { each: true })
  status?: string[];
  @ApiPropertyOptional() @IsOptional() @IsMongoId() customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() productId?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() loanOfficerId?: string;
}

export class CommentDto {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(1000) comments?: string;
}

export class ReasonRequiredDto {
  @ApiProperty() @Trim() @IsString() @MaxLength(1000) reason: string;
}

export class CreditAssessmentDto {
  @ApiProperty() @IsCents() monthlyIncomeCents: number;
  @ApiProperty() @IsCents() monthlyExpensesCents: number;
  @ApiProperty() @IsCents() existingObligationsCents: number;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(2000) notes?: string;
}

export class RecommendDto extends CommentDto {
  @ApiProperty({ type: CreditAssessmentDto }) @ValidateNested() @Type(() => CreditAssessmentDto) creditAssessment: CreditAssessmentDto;
}

export class ApproveDto extends CommentDto {
  @ApiPropertyOptional({ description: 'Approve a lower amount than requested (cents)' }) @IsOptional() @IsCents({ min: 1 }) approvedAmountCents?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(520) approvedTenure?: number;
}

export class CalculatorDto {
  @ApiPropertyOptional({ description: 'Use the terms of this product' }) @IsOptional() @IsMongoId() productId?: string;
  @ApiProperty() @IsCents({ min: 1 }) principalCents: number;
  @ApiProperty() @IsInt() @Min(1) @Max(520) tenure: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(200) annualInterestRate?: number;
  @ApiPropertyOptional({ enum: INTEREST_METHODS }) @IsOptional() @IsIn(INTEREST_METHODS) interestMethod?: (typeof INTEREST_METHODS)[number];
  @ApiPropertyOptional({ enum: REPAYMENT_FREQUENCIES }) @IsOptional() @IsIn(REPAYMENT_FREQUENCIES) repaymentFrequency?: (typeof REPAYMENT_FREQUENCIES)[number];
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() disbursementDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() firstDueDate?: string;
}
