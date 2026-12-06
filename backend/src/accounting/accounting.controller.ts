import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { parseDateOnly } from '../common/utils/dates.js';
import { AccountsService } from './accounts.service.js';
import {
  AsOfQueryDto,
  CreateAccountDto,
  FiscalYearQueryDto,
  GenerateYearDto,
  JournalQueryDto,
  LedgerQueryDto,
  ManualJournalDto,
  PeriodQueryDto,
  ReasonDto,
  ReverseJournalDto,
  UpdateAccountDto,
} from './dto/accounting.dto.js';
import { JournalService } from './journal.service.js';
import { LedgerService } from './ledger.service.js';
import { PeriodsService } from './periods.service.js';

@ApiTags('Accounting')
@ApiBearerAuth()
@Controller('accounting')
export class AccountingController {
  constructor(
    private readonly accounts: AccountsService,
    private readonly journals: JournalService,
    private readonly periods: PeriodsService,
    private readonly ledger: LedgerService,
  ) {}

  // Chart of accounts
  @Get('accounts')
  @RequirePermissions('accounting.read')
  listAccounts(@Query('includeInactive') includeInactive?: string) {
    return this.accounts.list({ includeInactive: includeInactive === 'true' });
  }

  /** Cash/bank accounts — needed by cashiers choosing a payment source. */
  @Get('cash-accounts')
  cashAccounts() {
    return this.accounts.cashAccounts();
  }

  @Post('accounts')
  @SkipAudit()
  @RequirePermissions('accounting.manageAccounts')
  createAccount(@Body() dto: CreateAccountDto, @CurrentUser() user: AuthUser) {
    return this.accounts.create(dto, user);
  }

  @Patch('accounts/:id')
  @SkipAudit()
  @RequirePermissions('accounting.manageAccounts')
  updateAccount(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateAccountDto, @CurrentUser() user: AuthUser) {
    return this.accounts.update(id, dto, user);
  }

  // Journals
  @Get('journals')
  @RequirePermissions('accounting.read')
  listJournals(@Query() query: JournalQueryDto, @CurrentUser() user: AuthUser) {
    return this.journals.list(query, user);
  }

  @Get('journals/:id')
  @RequirePermissions('accounting.read')
  getJournal(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.journals.findById(id, user);
  }

  @Post('journals')
  @SkipAudit()
  @RequirePermissions('journals.create')
  createJournal(@Body() dto: ManualJournalDto, @CurrentUser() user: AuthUser) {
    return this.journals.createDraft(dto, user);
  }

  @Put('journals/:id')
  @SkipAudit()
  @RequirePermissions('journals.create')
  updateJournal(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ManualJournalDto, @CurrentUser() user: AuthUser) {
    return this.journals.updateDraft(id, dto, user);
  }

  @Delete('journals/:id')
  @SkipAudit()
  @RequirePermissions('journals.create')
  discardJournal(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.journals.discardDraft(id, user);
  }

  @Post('journals/:id/submit')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('journals.create')
  submitJournal(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.journals.submit(id, user);
  }

  @Post('journals/:id/approve')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('journals.approve')
  approveJournal(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.journals.approve(id, user);
  }

  @Post('journals/:id/reject')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('journals.approve')
  rejectJournal(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ReasonDto, @CurrentUser() user: AuthUser) {
    return this.journals.reject(id, dto.reason, user);
  }

  @Post('journals/:id/reverse')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('journals.approve')
  reverseJournal(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ReverseJournalDto, @CurrentUser() user: AuthUser) {
    return this.journals.reverseManual(id, dto.reason, dto.date, user);
  }

  // Fiscal periods
  @Get('periods')
  @RequirePermissions('accounting.read')
  listPeriods(@Query() query: FiscalYearQueryDto) {
    return this.periods.list(query.fiscalYear);
  }

  @Post('periods/generate')
  @RequirePermissions('periods.manage')
  generateYear(@Body() dto: GenerateYearDto) {
    return this.periods.generateYear(parseDateOnly(dto.date));
  }

  @Post('periods/:id/close')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('periods.manage')
  closePeriod(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.periods.setStatus(id, 'CLOSED', user);
  }

  @Post('periods/:id/reopen')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('periods.manage')
  reopenPeriod(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.periods.setStatus(id, 'OPEN', user);
  }

  // Reports
  @Get('reports/trial-balance')
  @RequirePermissions('accounting.read')
  trialBalance(@Query() query: AsOfQueryDto, @CurrentUser() user: AuthUser) {
    return this.ledger.trialBalance(user, query.asOf, query.branchId);
  }

  @Get('reports/general-ledger')
  @RequirePermissions('accounting.read')
  generalLedger(@Query() query: LedgerQueryDto, @CurrentUser() user: AuthUser) {
    return this.ledger.generalLedger(user, query.accountId, query.from, query.to, query.branchId);
  }

  @Get('reports/profit-and-loss')
  @RequirePermissions('accounting.read')
  profitAndLoss(@Query() query: PeriodQueryDto, @CurrentUser() user: AuthUser) {
    return this.ledger.profitAndLoss(user, query.from, query.to, query.branchId);
  }

  @Get('reports/balance-sheet')
  @RequirePermissions('accounting.read')
  balanceSheet(@Query() query: AsOfQueryDto, @CurrentUser() user: AuthUser) {
    return this.ledger.balanceSheet(user, query.asOf, query.branchId);
  }

  @Get('reports/daybook')
  @RequirePermissions('accounting.read')
  daybook(@Query() query: PeriodQueryDto, @CurrentUser() user: AuthUser) {
    return this.ledger.daybook(user, query.from, query.to, query.branchId);
  }
}
