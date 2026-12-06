import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { ArrearsJobService } from './arrears-job.service.js';
import { CalculatorDto } from './dto/loan-application.dto.js';
import { LoanQueryDto } from './dto/loan.dto.js';
import { LoanApplicationsService } from './loan-applications.service.js';
import { LoansService } from './loans.service.js';

@ApiTags('Loans')
@ApiBearerAuth()
@Controller('loans')
export class LoansController {
  constructor(
    private readonly loans: LoansService,
    private readonly applications: LoanApplicationsService,
    private readonly arrears: ArrearsJobService,
  ) {}

  /** Installment schedule preview (no data is written). */
  @Post('calculator')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('loans.read')
  calculate(@Body() dto: CalculatorDto) {
    return this.applications.calculate(dto);
  }

  @Post('arrears/run')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('collections.manage')
  runArrears(@CurrentUser() user: AuthUser) {
    return this.arrears.run('MANUAL', user);
  }

  @Get('arrears/runs')
  @RequirePermissions('collections.manage')
  arrearsRuns() {
    return this.arrears.recentRuns();
  }

  @Get()
  @RequirePermissions('loans.read')
  list(@Query() query: LoanQueryDto, @CurrentUser() user: AuthUser) {
    return this.loans.list(query, user);
  }

  @Get(':id')
  @RequirePermissions('loans.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.loans.findById(id, user);
  }

  @Get(':id/schedule')
  @RequirePermissions('loans.read')
  schedule(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.loans.schedule(id, user);
  }

  @Get(':id/receipts')
  @RequirePermissions('loans.read', 'repayments.read')
  receipts(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.loans.receipts(id, user);
  }

  @Get(':id/statement')
  @RequirePermissions('loans.read')
  statement(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.loans.statement(id, user);
  }
}
