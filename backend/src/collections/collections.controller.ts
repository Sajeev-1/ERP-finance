import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { BranchQueryDto } from '../common/dto/branch-query.dto.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { CollectionsService } from './collections.service.js';
import { AssignDto, CreateActionDto, PromiseQueryDto, WorklistQueryDto } from './dto/collection.dto.js';

@ApiTags('Collections')
@ApiBearerAuth()
@Controller('collections')
export class CollectionsController {
  constructor(private readonly collections: CollectionsService) {}

  @Get('worklist')
  @RequirePermissions('collections.read')
  worklist(@Query() query: WorklistQueryDto, @CurrentUser() user: AuthUser) {
    return this.collections.worklist(query, user);
  }

  @Get('summary')
  @RequirePermissions('collections.read')
  summary(@Query() query: BranchQueryDto, @CurrentUser() user: AuthUser) {
    return this.collections.summary(user, query.branchId);
  }

  @Get('promises')
  @RequirePermissions('collections.read')
  promises(@Query() query: PromiseQueryDto, @CurrentUser() user: AuthUser) {
    return this.collections.promises(query, user);
  }

  @Post('assign')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('collections.manage')
  assign(@Body() dto: AssignDto, @CurrentUser() user: AuthUser) {
    return this.collections.assign(dto, user);
  }

  @Get('loans/:loanId/actions')
  @RequirePermissions('collections.read')
  actions(@Param('loanId', ParseObjectIdPipe) loanId: string, @CurrentUser() user: AuthUser) {
    return this.collections.listActions(loanId, user);
  }

  @Post('loans/:loanId/actions')
  @RequirePermissions('collections.act')
  addAction(@Param('loanId', ParseObjectIdPipe) loanId: string, @Body() dto: CreateActionDto, @CurrentUser() user: AuthUser) {
    return this.collections.addAction(loanId, dto, user);
  }
}
