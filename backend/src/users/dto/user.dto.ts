import { ApiProperty, ApiPropertyOptional, OmitType, PartialType } from '@nestjs/swagger';
import { ArrayMinSize, ArrayUnique, IsArray, IsEmail, IsIn, IsMongoId, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { PaginationQueryDto } from '../../common/dto/pagination.dto.js';
import { Trim } from '../../common/decorators/validation.decorators.js';
import { Transform } from 'class-transformer';

export class CreateUserDto {
  @ApiProperty() @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value)) @IsEmail()
  email: string;

  @ApiProperty() @Trim() @IsString() @MaxLength(120) fullName: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @Matches(/^[A-Za-z0-9-]{2,20}$/) employeeCode?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @Matches(/^[0-9+\-\s]{9,15}$/) phone?: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(80) designation?: string;

  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsMongoId({ each: true })
  roleIds: string[];

  @ApiProperty() @IsMongoId() branchId: string;

  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayUnique() @IsMongoId({ each: true })
  allowedBranchIds?: string[];

  @ApiPropertyOptional({ description: 'Initial password. Omit to generate a temporary one.' })
  @IsOptional() @IsString() @MaxLength(128)
  password?: string;
}

export class UpdateUserDto extends PartialType(OmitType(CreateUserDto, ['password', 'email'] as const)) {}

export class UserQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() roleId?: string;
  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE'] }) @IsOptional() @IsIn(['ACTIVE', 'INACTIVE']) status?: 'ACTIVE' | 'INACTIVE';
}

export class UserLookupQueryDto {
  @ApiPropertyOptional({ description: 'Only users holding this permission' }) @IsOptional() @IsString() @MaxLength(60) permission?: string;
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) search?: string;
}

export class SetUserStatusDto {
  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE'] }) @IsIn(['ACTIVE', 'INACTIVE']) status: 'ACTIVE' | 'INACTIVE';
}
