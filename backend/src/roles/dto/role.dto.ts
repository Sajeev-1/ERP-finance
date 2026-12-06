import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { ArrayUnique, IsArray, IsIn, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import { IsCents, Trim, UpperTrim } from '../../common/decorators/validation.decorators.js';
import { ALL_PERMISSIONS } from '../../permissions/permission.constants.js';

export class CreateRoleDto {
  @ApiProperty({ example: 'RECOVERY_OFFICER' })
  @UpperTrim() @Matches(/^[A-Z][A-Z0-9_]{2,40}$/, { message: 'code must be UPPER_SNAKE_CASE' })
  code: string;

  @ApiProperty() @Trim() @IsString() @MaxLength(80) name: string;
  @ApiPropertyOptional() @IsOptional() @Trim() @IsString() @MaxLength(300) description?: string;

  @ApiProperty({ isArray: true, enum: ALL_PERMISSIONS })
  @IsArray() @ArrayUnique() @IsIn(ALL_PERMISSIONS, { each: true })
  permissions: string[];

  @ApiPropertyOptional({ description: 'Loan approval limit in cents' })
  // Number.MAX_SAFE_INTEGER is the "unlimited" sentinel used by the seeded top roles.
  @IsOptional() @IsCents({ max: Number.MAX_SAFE_INTEGER })
  approvalLimitCents?: number;
}

export class UpdateRoleDto extends PartialType(CreateRoleDto) {}
