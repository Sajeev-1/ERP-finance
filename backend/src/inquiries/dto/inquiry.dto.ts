import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsIn, IsInt, IsMongoId, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { IsCents, IsDateOnly, IsSriLankanMobile, Trim, UpperTrim } from '../../common/decorators/validation.decorators.js';
import { CreateCustomerDto } from '../../customers/dto/customer.dto.js';
import { INQUIRY_SOURCES, INQUIRY_STATUSES, INQUIRY_TYPES } from '../inquiry.constants.js';

export class CreateInquiryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiProperty({ enum: INQUIRY_SOURCES }) @IsIn(INQUIRY_SOURCES) source: string;
  @ApiPropertyOptional({ enum: INQUIRY_TYPES }) @IsOptional() @IsIn(INQUIRY_TYPES) inquiryType?: string;
  @ApiProperty() @Trim() @IsString() @MaxLength(150) name: string;
  @ApiProperty() @Trim() @IsSriLankanMobile() mobile: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
  @ApiPropertyOptional() @IsOptional() @UpperTrim() @IsString() @MaxLength(12) nic?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(80) city?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() productId?: string;
  @ApiPropertyOptional() @IsOptional() @IsCents() requestedAmountCents?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(1) @Max(360) requestedTenureMonths?: number;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(2000) notes?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() assignedTo?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() nextFollowUpDate?: string;
}

export class UpdateInquiryDto extends PartialType(CreateInquiryDto) {}

export class InquiryQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional({ enum: INQUIRY_STATUSES }) @IsOptional() @IsIn(INQUIRY_STATUSES) status?: string;
  @ApiPropertyOptional({ enum: INQUIRY_SOURCES }) @IsOptional() @IsIn(INQUIRY_SOURCES) source?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() assignedTo?: string;
  @ApiPropertyOptional({ description: 'Only my inquiries' })
  @IsOptional() @Transform(({ value }) => value === true || value === 'true')
  mine?: boolean;
  @ApiPropertyOptional({ enum: ['today', 'overdue', 'upcoming'] }) @IsOptional() @IsIn(['today', 'overdue', 'upcoming'])
  followUp?: 'today' | 'overdue' | 'upcoming';
}

export class AddFollowUpDto {
  @ApiProperty() @Trim() @IsString() @MaxLength(1000) note: string;
  @ApiPropertyOptional({ enum: ['CONTACTED', 'FOLLOW_UP'] }) @IsOptional() @IsIn(['CONTACTED', 'FOLLOW_UP']) status?: 'CONTACTED' | 'FOLLOW_UP';
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() nextFollowUpDate?: string;
}

export class SetInquiryStatusDto {
  @ApiProperty({ enum: ['NEW', 'CONTACTED', 'FOLLOW_UP', 'CLOSED'] }) @IsIn(['NEW', 'CONTACTED', 'FOLLOW_UP', 'CLOSED'])
  status: 'NEW' | 'CONTACTED' | 'FOLLOW_UP' | 'CLOSED';
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(300) reason?: string;
}

/** Conversion uses the full customer registration form, pre-filled from the inquiry by the UI. */
export class ConvertInquiryDto extends CreateCustomerDto {}
