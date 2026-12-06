import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { BranchesService } from './branches.service.js';
import { BranchQueryDto, CreateBranchDto, UpdateBranchDto } from './dto/branch.dto.js';

@ApiTags('Branches')
@ApiBearerAuth()
@Controller('branches')
export class BranchesController {
  constructor(private readonly branches: BranchesService) {}

  @Get()
  @RequirePermissions('branches.read')
  list(@Query() query: BranchQueryDto, @CurrentUser() user: AuthUser) {
    return this.branches.list(query, user);
  }

  @Get('accessible')
  accessible(@CurrentUser() user: AuthUser) {
    return this.branches.accessible(user);
  }

  @Get(':id')
  @RequirePermissions('branches.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.branches.findById(id, user);
  }

  @Post()
  @SkipAudit()
  @RequirePermissions('branches.manage')
  create(@Body() dto: CreateBranchDto, @CurrentUser() user: AuthUser) {
    return this.branches.create(dto, user);
  }

  @Patch(':id')
  @SkipAudit()
  @RequirePermissions('branches.manage')
  update(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateBranchDto, @CurrentUser() user: AuthUser) {
    return this.branches.update(id, dto, user);
  }
}
