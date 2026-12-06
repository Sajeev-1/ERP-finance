import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsMongoId, IsOptional, IsString, Matches, MaxLength, ValidateIf, ValidateNested } from 'class-validator';
import { AddressDto } from '../../common/dto/address.dto.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { IsCents, IsDateOnly, IsNic, IsSriLankanMobile, Trim, UpperTrim } from '../../common/decorators/validation.decorators.js';
import {
  CUSTOMER_STATUSES,
  CUSTOMER_TYPES,
  GENDERS,
  INTERACTION_TYPES,
  KYC_STATUSES,
  LANGUAGES,
  MARITAL_STATUSES,
  RISK_RATINGS,
  TITLES,
} from '../customer.constants.js';

export class ContactPersonDto {
  @ApiProperty() @Trim() @IsString() @MaxLength(120) name: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(80) designation?: string;
  @ApiPropertyOptional() @IsOptional() @IsSriLankanMobile() mobile?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
}

export class CreateCustomerDto {
  @ApiProperty({ enum: CUSTOMER_TYPES }) @IsIn(CUSTOMER_TYPES) type: (typeof CUSTOMER_TYPES)[number];

  @ApiPropertyOptional({ description: 'Defaults to the user’s primary branch' }) @IsOptional() @IsMongoId()
  branchId?: string;

  @ApiProperty() @Trim() @IsString() @MaxLength(200) fullName: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(120) nameWithInitials?: string;
  @ApiPropertyOptional({ enum: TITLES }) @IsOptional() @IsIn(TITLES) title?: string;

  @ApiPropertyOptional({ example: '198534000937' })
  @ValidateIf((o: CreateCustomerDto) => o.type === 'INDIVIDUAL' || o.nic !== undefined)
  @UpperTrim() @IsNic()
  nic?: string;

  @ApiPropertyOptional({ description: 'Derived from the NIC when omitted' }) @IsOptional() @IsDateOnly() dateOfBirth?: string;
  @ApiPropertyOptional({ enum: GENDERS }) @IsOptional() @IsIn(GENDERS) gender?: string;
  @ApiPropertyOptional({ enum: MARITAL_STATUSES }) @IsOptional() @IsIn(MARITAL_STATUSES) maritalStatus?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(60) nationality?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(100) occupation?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(150) employer?: string;
  @ApiPropertyOptional() @IsOptional() @IsCents() monthlyIncomeCents?: number;

  @ApiPropertyOptional({ example: 'PV 12345' })
  @ValidateIf((o: CreateCustomerDto) => o.type === 'CORPORATE' || o.businessRegNo !== undefined)
  @UpperTrim() @Matches(/^[A-Z0-9 /-]{3,30}$/, { message: 'businessRegNo is not valid' })
  businessRegNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() dateOfIncorporation?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(150) natureOfBusiness?: string;
  @ApiPropertyOptional({ type: ContactPersonDto }) @IsOptional() @ValidateNested() @Type(() => ContactPersonDto)
  contactPerson?: ContactPersonDto;

  @ApiProperty({ example: '0771234567' }) @Trim() @IsSriLankanMobile() mobile: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @Matches(/^[0-9+\-\s]{9,15}$/) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
  @ApiProperty({ type: AddressDto }) @ValidateNested() @Type(() => AddressDto) address: AddressDto;
  @ApiPropertyOptional({ enum: LANGUAGES }) @IsOptional() @IsIn(LANGUAGES) preferredLanguage?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() relationshipOfficerId?: string;
}

export class UpdateCustomerDto extends PartialType(OmitType(CreateCustomerDto, ['type', 'branchId'] as const)) {}

export class CustomerQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional({ enum: CUSTOMER_TYPES }) @IsOptional() @IsIn(CUSTOMER_TYPES) type?: string;
  @ApiPropertyOptional({ enum: KYC_STATUSES }) @IsOptional() @IsIn(KYC_STATUSES) kycStatus?: string;
  @ApiPropertyOptional({ enum: CUSTOMER_STATUSES }) @IsOptional() @IsIn(CUSTOMER_STATUSES) status?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() relationshipOfficerId?: string;
}

export class DuplicateCheckQueryDto {
  @ApiPropertyOptional() @IsOptional() @UpperTrim() @IsString() @MaxLength(20) nic?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(15) mobile?: string;
  @ApiPropertyOptional() @IsOptional() @UpperTrim() @IsString() @MaxLength(30) businessRegNo?: string;
}

export class SetCustomerStatusDto {
  @ApiProperty({ enum: CUSTOMER_STATUSES }) @IsIn(CUSTOMER_STATUSES) status: (typeof CUSTOMER_STATUSES)[number];
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(300) reason?: string;
}

export class VerifyKycDto {
  @ApiProperty({ enum: RISK_RATINGS }) @IsIn(RISK_RATINGS) riskRating: (typeof RISK_RATINGS)[number];
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isPep?: boolean;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500) remarks?: string;
}

export class KycRemarksDto {
  @ApiProperty() @Trim() @IsString() @MaxLength(500) remarks: string;
}

export class SubmitKycDto {
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(500) remarks?: string;
}

export class CreateInteractionDto {
  @ApiProperty({ enum: INTERACTION_TYPES }) @IsIn(INTERACTION_TYPES) type: (typeof INTERACTION_TYPES)[number];
  @ApiProperty() @Trim() @IsString() @MaxLength(150) subject: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(2000) notes?: string;
  @ApiPropertyOptional({ description: 'Defaults to now (ISO date-time)' }) @IsOptional() @IsString() occurredAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateOnly() followUpDate?: string;
}
