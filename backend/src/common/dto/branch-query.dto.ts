import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsMongoId, IsOptional } from 'class-validator';

export class BranchQueryDto {
  @ApiPropertyOptional() @IsOptional() @IsMongoId() branchId?: string;
}
