import { Controller, ForbiddenException, Get, Query, StreamableFile } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { hasPermission } from '../common/branch-scope.js';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { toCsv } from '../common/utils/csv.js';
import { businessToday, toDateOnlyString } from '../common/utils/dates.js';
import { ReportQueryDto } from './dto/report.dto.js';
import { ReportsService, type Report } from './reports.service.js';

@ApiTags('Reports')
@ApiBearerAuth()
@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  @Get('portfolio')
  @RequirePermissions('reports.view', 'loans.read')
  async portfolio(@Query() q: ReportQueryDto, @CurrentUser() user: AuthUser) {
    return this.respond(await this.reports.portfolio(q, user), q, user);
  }

  @Get('disbursements')
  @RequirePermissions('reports.view', 'loans.read')
  async disbursements(@Query() q: ReportQueryDto, @CurrentUser() user: AuthUser) {
    return this.respond(await this.reports.disbursementRegister(q, user), q, user);
  }

  @Get('collections')
  @RequirePermissions('reports.view', 'repayments.read')
  async collections(@Query() q: ReportQueryDto, @CurrentUser() user: AuthUser) {
    return this.respond(await this.reports.collectionRegister(q, user), q, user);
  }

  @Get('arrears-ageing')
  @RequirePermissions('reports.view', 'loans.read')
  async arrears(@Query() q: ReportQueryDto, @CurrentUser() user: AuthUser) {
    return this.respond(await this.reports.arrearsAgeing(q, user), q, user);
  }

  /** JSON by default; `?format=csv` streams a spreadsheet-safe CSV (requires reports.export). */
  private respond<T extends Report<Record<string, unknown>>>(report: T, q: ReportQueryDto, user: AuthUser) {
    const { columns, ...body } = report;
    if (q.format !== 'csv') return body;
    if (!hasPermission(user, 'reports.export')) throw new ForbiddenException({ message: 'You cannot export reports', code: 'PERMISSION_DENIED' });
    const csv = toCsv(report.rows, columns);
    return new StreamableFile(Buffer.from(csv, 'utf8'), {
      type: 'text/csv; charset=utf-8',
      disposition: `attachment; filename="${report.name}-${toDateOnlyString(businessToday())}.csv"`,
    });
  }
}
