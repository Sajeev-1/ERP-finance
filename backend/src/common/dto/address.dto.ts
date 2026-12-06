import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { Trim } from '../decorators/validation.decorators.js';
import { DISTRICTS, PROVINCES } from '../sri-lanka.js';

export class AddressDto {
  @ApiProperty() @Trim() @IsString() @MaxLength(150)
  line1: string;

  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(150)
  line2?: string;

  @ApiProperty() @Trim() @IsString() @MaxLength(80)
  city: string;

  @ApiProperty({ enum: DISTRICTS }) @IsIn(DISTRICTS)
  district: string;

  @ApiProperty({ enum: PROVINCES }) @IsIn(PROVINCES)
  province: string;

  @ApiPropertyOptional() @IsOptional() @Matches(/^\d{5}$/, { message: 'postalCode must be 5 digits' })
  postalCode?: string;
}
