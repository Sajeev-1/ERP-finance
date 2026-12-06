import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsMongoId, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { IsCents, IsDateOnly, Trim } from '../../common/decorators/validation.decorators.js';
import { DateRangeQueryDto } from '../../common/dto/date-range.dto.js';
import { PAYMENT_METHODS } from '../../disbursements/schemas/disbursement.schema.js';

export class CreateRepaymentDto {
  @ApiProperty() @IsMongoId() loanId: string;
  @ApiProperty({ description: 'Cents' }) @IsCents({ min: 1 }) amountCents: number;
  @ApiPropertyOptional({ description: 'YYYY-MM-DD; defaults to today, cannot be in the future' }) @IsOptional() @IsDateOnly() paymentDate?: string;
  @ApiProperty({ enum: PAYMENT_METHODS }) @IsIn(PAYMENT_METHODS) paymentMethod: (typeof PAYMENT_METHODS)[number];
  @ApiProperty({ example: '1110' }) @Matches(/^\d{3,10}$/) cashAccountCode: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(100) reference?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500) notes?: string;
}

export class ReverseRepaymentDto {
  @ApiProperty() @Trim() @IsString() @MaxLength(500) reason: string;
}

export class RepaymentQueryDto extends DateRangeQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() loanId?: string;
  @ApiPropertyOptional({ enum: ['POSTED', 'REVERSED'] }) @IsOptional() @IsIn(['POSTED', 'REVERSED']) status?: string;
}
