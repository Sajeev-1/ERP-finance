import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsMongoId, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { IsDateOnly, Trim } from '../../common/decorators/validation.decorators.js';
import { DateRangeQueryDto } from '../../common/dto/date-range.dto.js';
import { PAYMENT_METHODS } from '../schemas/disbursement.schema.js';

export class DisburseDto {
  @ApiProperty() @IsMongoId() applicationId: string;
  @ApiPropertyOptional({ description: 'Value date (YYYY-MM-DD); defaults to today, cannot be in the future' }) @IsOptional() @IsDateOnly() date?: string;
  @ApiPropertyOptional({ description: 'Override the first installment date' }) @IsOptional() @IsDateOnly() firstDueDate?: string;
  @ApiProperty({ enum: PAYMENT_METHODS }) @IsIn(PAYMENT_METHODS) paymentMethod: (typeof PAYMENT_METHODS)[number];
  @ApiProperty({ description: 'Cash/bank GL account paying out', example: '1110' }) @Matches(/^\d{3,10}$/) cashAccountCode: string;
  @ApiPropertyOptional({ description: 'Cheque / transfer reference' }) @IsOptional() @Trim() @IsString() @MaxLength(100) reference?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500) notes?: string;
}

export class DisbursementQueryDto extends DateRangeQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() loanId?: string;
}
