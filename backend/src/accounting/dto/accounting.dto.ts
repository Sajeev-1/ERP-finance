import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsMongoId,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { DateRangeQueryDto } from '../../common/dto/date-range.dto.js';
import { IsDateOnly, Trim } from '../../common/decorators/validation.decorators.js';
import { ACCOUNT_TYPES, JOURNAL_SOURCES, JOURNAL_STATUSES } from '../accounting.constants.js';

export class CreateAccountDto {
  @ApiProperty({ example: '5360' }) @Matches(/^\d{3,10}$/, { message: 'code must be 3–10 digits' }) code: string;
  @ApiProperty() @Trim() @IsString() @MaxLength(120) name: string;
  @ApiProperty({ enum: ACCOUNT_TYPES }) @IsIn(ACCOUNT_TYPES) type: (typeof ACCOUNT_TYPES)[number];
  @ApiPropertyOptional() @IsOptional() @IsMongoId() parentId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isGroup?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isCashOrBank?: boolean;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(300) description?: string;
}

export class UpdateAccountDto extends PartialType(OmitType(CreateAccountDto, ['code', 'type', 'parentId'] as const)) {
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isActive?: boolean;
}

export class JournalLineDto {
  @ApiProperty() @IsMongoId() accountId: string;
  @ApiProperty({ description: 'Cents' }) @IsInt() @Min(0) debitCents: number;
  @ApiProperty({ description: 'Cents' }) @IsInt() @Min(0) creditCents: number;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(200) description?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
}

export class ManualJournalDto {
  @ApiProperty({ example: '2026-12-05' }) @IsDateOnly() date: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiProperty() @Trim() @IsString() @MaxLength(300) narration: string;
  @ApiProperty({ type: [JournalLineDto] })
  @IsArray() @ArrayMinSize(2) @ArrayMaxSize(100) @ValidateNested({ each: true }) @Type(() => JournalLineDto)
  lines: JournalLineDto[];
}

export class JournalQueryDto extends DateRangeQueryDto {
  @ApiPropertyOptional({ enum: JOURNAL_STATUSES }) @IsOptional() @IsIn(JOURNAL_STATUSES) status?: string;
  @ApiPropertyOptional({ enum: JOURNAL_SOURCES }) @IsOptional() @IsIn(JOURNAL_SOURCES) source?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() accountId?: string;
}

export class ReasonDto {
  @ApiProperty() @Trim() @IsString() @MaxLength(300) reason: string;
}

export class ReverseJournalDto extends ReasonDto {
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() date?: string;
}

export class AsOfQueryDto {
  @ApiPropertyOptional({ description: 'Defaults to today' }) @IsOptional() @IsDateOnly() asOf?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
}

export class PeriodQueryDto {
  @ApiProperty() @IsDateOnly() from: string;
  @ApiProperty() @IsDateOnly() to: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
}

export class LedgerQueryDto extends PeriodQueryDto {
  @ApiProperty() @IsMongoId() accountId: string;
}

export class FiscalYearQueryDto {
  @ApiPropertyOptional({ example: '2026/27' }) @IsOptional() @Matches(/^\d{4}(\/\d{2})?$/) fiscalYear?: string;
}

export class GenerateYearDto {
  @ApiProperty({ description: 'Any date inside the fiscal year', example: '2026-04-01' }) @IsDateOnly() date: string;
}
