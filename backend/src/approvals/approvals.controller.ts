import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ApprovalsService } from './approvals.service.js';
import { UpdateWorkflowDto } from './dto/approval.dto.js';

@ApiTags('Approval workflow')
@ApiBearerAuth()
@Controller('approvals')
export class ApprovalsController {
  constructor(private readonly approvals: ApprovalsService) {}

  @Get('workflows/loan-application')
  @RequirePermissions('loans.read')
  getLoanWorkflow() {
    return this.approvals.getWorkflow('LOAN_APPLICATION');
  }

  @Put('workflows/loan-application')
  @SkipAudit()
  @RequirePermissions('settings.manage')
  updateLoanWorkflow(@Body() dto: UpdateWorkflowDto, @CurrentUser() user: AuthUser) {
    return this.approvals.updateWorkflow('LOAN_APPLICATION', dto, user);
  }
}
