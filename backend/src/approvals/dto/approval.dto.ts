import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Matches, MaxLength, Min, ValidateNested } from 'class-validator';
import { Trim } from '../../common/decorators/validation.decorators.js';

export class ApprovalTierDto {
  @ApiProperty() @Trim() @IsString() @MaxLength(80) name: string;
  @ApiPropertyOptional({ nullable: true, description: 'Cents; null = unlimited' }) @IsOptional() @IsInt() @Min(1) maxAmountCents?: number | null;
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMinSize(1) @Matches(/^[A-Z][A-Z0-9_]+$/, { each: true }) roleCodes: string[];
}

export class UpdateWorkflowDto {
  @ApiProperty({ type: [ApprovalTierDto] }) @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => ApprovalTierDto) tiers: ApprovalTierDto[];
  @ApiProperty() @IsBoolean() requireRecommendation: boolean;
}
