import { Body, Controller, Get, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { DisbursementsService } from './disbursements.service.js';
import { DisburseDto, DisbursementQueryDto } from './dto/disbursement.dto.js';

@ApiTags('Disbursements')
@ApiBearerAuth()
@Controller('disbursements')
export class DisbursementsController {
  constructor(private readonly disbursements: DisbursementsService) {}

  @Get()
  @RequirePermissions('loans.read')
  list(@Query() query: DisbursementQueryDto, @CurrentUser() user: AuthUser) {
    return this.disbursements.list(query, user);
  }

  @Get(':id')
  @RequirePermissions('loans.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.disbursements.findById(id, user);
  }

  /** Disburses an approved application: creates the loan, schedule, voucher and journal entry. */
  @Post()
  @SkipAudit()
  @RequirePermissions('loans.disburse')
  disburse(@Body() dto: DisburseDto, @CurrentUser() user: AuthUser) {
    return this.disbursements.disburse(dto.applicationId, dto, user);
  }
}
