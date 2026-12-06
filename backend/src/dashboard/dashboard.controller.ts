import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { BranchQueryDto } from '../common/dto/branch-query.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { DashboardService } from './dashboard.service.js';

@ApiTags('Dashboard')
@ApiBearerAuth()
@Controller('dashboard')
export class DashboardController {
  constructor(private readonly dashboard: DashboardService) {}

  @Get('summary')
  @RequirePermissions('dashboard.view')
  summary(@Query() query: BranchQueryDto, @CurrentUser() user: AuthUser) {
    return this.dashboard.summary(user, query.branchId);
  }
}
