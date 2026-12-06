import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsInt, IsMongoId, IsOptional, IsString, MaxLength, Min, ValidateIf, ValidateNested } from 'class-validator';
import { IsCents, IsDateOnly, Trim } from '../../common/decorators/validation.decorators.js';
import { DateRangeQueryDto } from '../../common/dto/date-range.dto.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { COLLECTION_ACTION_TYPES, COLLECTION_OUTCOMES, PROMISE_STATUSES } from '../collection.constants.js';

export class WorklistQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional({ description: 'Arrears bucket code, e.g. DPD_31_60' }) @IsOptional() @IsString() @MaxLength(30) bucket?: string;
  @ApiPropertyOptional({ default: 1 }) @IsOptional() @Type(() => Number) @IsInt() @Min(0) minDpd?: number;
  @ApiPropertyOptional({ description: 'Only loans assigned to me' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  mine?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() collectionOfficerId?: string;
  @ApiPropertyOptional({ description: 'Only loans without an assigned officer' })
  @IsOptional()
  @Transform(({ value }) => value === true || value === 'true')
  @IsBoolean()
  unassigned?: boolean;
}

export class AssignDto {
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayMaxSize(500) @IsMongoId({ each: true }) loanIds: string[];
  @ApiPropertyOptional({ nullable: true, description: 'null to unassign' }) @IsOptional() @IsMongoId() officerId?: string | null;
}

export class PromiseDto {
  @ApiProperty() @IsCents({ min: 1 }) amountCents: number;
  @ApiProperty() @IsDateOnly() promisedDate: string;
}

export class CreateActionDto {
  @ApiProperty({ enum: COLLECTION_ACTION_TYPES }) @IsIn(COLLECTION_ACTION_TYPES) type: (typeof COLLECTION_ACTION_TYPES)[number];
  @ApiProperty({ enum: COLLECTION_OUTCOMES }) @IsIn(COLLECTION_OUTCOMES) outcome: (typeof COLLECTION_OUTCOMES)[number];
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(2000) notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() nextActionDate?: string;
  @ApiPropertyOptional({ type: PromiseDto, description: 'Required for PROMISE_TO_PAY or outcome PROMISED' })
  @ValidateIf((o: CreateActionDto) => o.type === 'PROMISE_TO_PAY' || o.outcome === 'PROMISED' || o.promise !== undefined)
  @ValidateNested()
  @Type(() => PromiseDto)
  promise?: PromiseDto;
}

export class PromiseQueryDto extends DateRangeQueryDto {
  @ApiPropertyOptional({ enum: PROMISE_STATUSES }) @IsOptional() @IsIn(PROMISE_STATUSES) status?: string;
}
