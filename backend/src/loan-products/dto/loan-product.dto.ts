import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayUnique, IsArray, IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { IsCents, Trim, UpperTrim } from '../../common/decorators/validation.decorators.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { DOCUMENT_CATEGORIES } from '../../documents/document.constants.js';
import { FEE_TYPES, INTEREST_METHODS, REPAYMENT_FREQUENCIES } from '../../loans/engine/lending.types.js';
import { LOAN_TYPES } from '../schemas/loan-product.schema.js';

export class FeeRuleDto {
  @ApiProperty({ enum: FEE_TYPES }) @IsIn(FEE_TYPES) type: (typeof FEE_TYPES)[number];
  @ApiProperty({ description: 'PERCENT: % of principal. FIXED: cents.' }) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) value: number;
}

const GL = /^\d{3,10}$/;
export class ProductGlMappingDto {
  @ApiPropertyOptional() @IsOptional() @Matches(GL) loanPrincipal?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(GL) interestIncome?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(GL) penaltyIncome?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(GL) processingFeeIncome?: string;
  @ApiPropertyOptional() @IsOptional() @Matches(GL) documentationFeeIncome?: string;
}

export class CreateLoanProductDto {
  @ApiProperty({ example: 'PL-STD' }) @UpperTrim() @Matches(/^[A-Z0-9-]{2,20}$/) code: string;
  @ApiProperty() @Trim() @IsString() @MaxLength(100) name: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500) description?: string;
  @ApiPropertyOptional({ enum: LOAN_TYPES }) @IsOptional() @IsIn(LOAN_TYPES) loanType?: string;
  @ApiProperty({ enum: INTEREST_METHODS }) @IsIn(INTEREST_METHODS) interestMethod: (typeof INTEREST_METHODS)[number];
  @ApiProperty({ example: 26.5 }) @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(200) annualInterestRate: number;
  @ApiPropertyOptional({ enum: REPAYMENT_FREQUENCIES }) @IsOptional() @IsIn(REPAYMENT_FREQUENCIES) repaymentFrequency?: (typeof REPAYMENT_FREQUENCIES)[number];
  @ApiProperty() @IsCents({ min: 1 }) minAmountCents: number;
  @ApiProperty() @IsCents({ min: 1 }) maxAmountCents: number;
  @ApiProperty() @IsInt() @Min(1) @Max(520) minTenure: number;
  @ApiProperty() @IsInt() @Min(1) @Max(520) maxTenure: number;
  @ApiPropertyOptional({ type: FeeRuleDto }) @IsOptional() @ValidateNested() @Type(() => FeeRuleDto) processingFee?: FeeRuleDto;
  @ApiPropertyOptional({ type: FeeRuleDto }) @IsOptional() @ValidateNested() @Type(() => FeeRuleDto) documentationFee?: FeeRuleDto;
  @ApiPropertyOptional() @IsOptional() @IsNumber({ maxDecimalPlaces: 4 }) @Min(0) @Max(20) penaltyRatePerMonth?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(60) graceDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) @Max(5) minGuarantors?: number;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() requiresCollateral?: boolean;
  @ApiPropertyOptional({ isArray: true, enum: DOCUMENT_CATEGORIES })
  @IsOptional() @IsArray() @ArrayUnique() @IsIn(DOCUMENT_CATEGORIES, { each: true })
  requiredDocuments?: string[];
  @ApiPropertyOptional({ type: ProductGlMappingDto }) @IsOptional() @ValidateNested() @Type(() => ProductGlMappingDto) glMapping?: ProductGlMappingDto;
}

export class UpdateLoanProductDto extends PartialType(OmitType(CreateLoanProductDto, ['code'] as const)) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class LoanProductQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @Transform(({ value }) => value === true || value === 'true') @IsBoolean() activeOnly?: boolean;
}
