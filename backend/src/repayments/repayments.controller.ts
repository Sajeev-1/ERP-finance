import { Body, Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { CreateRepaymentDto, RepaymentQueryDto, ReverseRepaymentDto } from './dto/repayment.dto.js';
import { RepaymentsService } from './repayments.service.js';

@ApiTags('Repayments')
@ApiBearerAuth()
@Controller('repayments')
export class RepaymentsController {
  constructor(private readonly repayments: RepaymentsService) {}

  @Get()
  @RequirePermissions('repayments.read')
  list(@Query() query: RepaymentQueryDto, @CurrentUser() user: AuthUser) {
    return this.repayments.list(query, user);
  }

  @Get(':id')
  @RequirePermissions('repayments.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.repayments.findById(id, user);
  }

  @Post()
  @SkipAudit()
  @RequirePermissions('repayments.create')
  create(@Body() dto: CreateRepaymentDto, @CurrentUser() user: AuthUser) {
    return this.repayments.create(dto, user);
  }

  @Post(':id/reverse')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('repayments.reverse')
  reverse(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ReverseRepaymentDto, @CurrentUser() user: AuthUser) {
    return this.repayments.reverse(id, dto.reason, user);
  }
}
