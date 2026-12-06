import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsMongoId, IsOptional, IsString, Matches, MaxLength, ValidateNested } from 'class-validator';
import { AddressDto } from '../../common/dto/address.dto.js';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { IsDateOnly, Trim, UpperTrim } from '../../common/decorators/validation.decorators.js';

export class CreateBranchDto {
  @ApiProperty({ example: 'COL', description: '2–5 uppercase letters/digits, used in document numbers' })
  @UpperTrim() @Matches(/^[A-Z0-9]{2,5}$/, { message: 'code must be 2–5 uppercase letters or digits' })
  code: string;

  @ApiProperty({ example: 'Colombo Main Branch' }) @Trim() @IsString() @MaxLength(100)
  name: string;

  @ApiPropertyOptional({ type: AddressDto }) @IsOptional() @ValidateNested() @Type(() => AddressDto)
  address?: AddressDto;

  @ApiPropertyOptional() @IsOptional() @Trim() @Matches(/^[0-9+\-\s]{9,15}$/) phone?: string;
  @ApiPropertyOptional() @IsOptional() @IsEmail() email?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() managerId?: string;
  @ApiPropertyOptional() @IsOptional() @IsBoolean() isHeadOffice?: boolean;
  @ApiPropertyOptional({ example: '2020-01-15' }) @IsOptional() @IsDateOnly() openedOn?: string;
}

export class UpdateBranchDto extends PartialType(CreateBranchDto) {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] }) @IsOptional() @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

export class BranchQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] }) @IsOptional() @IsIn(['ACTIVE', 'INACTIVE'])
  status?: 'ACTIVE' | 'INACTIVE';
}

