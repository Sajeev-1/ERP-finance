import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsMongoId, IsOptional, IsString, MaxLength, Min } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { LOAN_STATUSES } from '../schemas/loan.schema.js';

export class LoanQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional({ enum: LOAN_STATUSES }) @IsOptional() @IsIn(LOAN_STATUSES) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() customerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() productId?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() loanOfficerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() collectionOfficerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(30) arrearsBucket?: string;
  @ApiPropertyOptional() @IsOptional() @Type(() => Number) @IsInt() @Min(0) minDpd?: number;
}
