import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import {
  ApproveDto,
  CommentDto,
  CreateLoanApplicationDto,
  LoanApplicationQueryDto,
  ReasonRequiredDto,
  RecommendDto,
  UpdateLoanApplicationDto,
} from './dto/loan-application.dto.js';
import { LoanApplicationsService } from './loan-applications.service.js';

@ApiTags('Loan applications')
@ApiBearerAuth()
@SkipAudit()
@Controller('loan-applications')
export class LoanApplicationsController {
  constructor(private readonly applications: LoanApplicationsService) {}

  @Get()
  @RequirePermissions('loans.read')
  list(@Query() query: LoanApplicationQueryDto, @CurrentUser() user: AuthUser) {
    return this.applications.list(query, user);
  }

  /** Items waiting for the current user's action (review, approval, disbursement, correction). */
  @Get('inbox')
  @RequirePermissions('loans.read')
  inbox(@CurrentUser() user: AuthUser) {
    return this.applications.inbox(user);
  }

  @Get(':id')
  @RequirePermissions('loans.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.applications.findById(id, user);
  }

  @Post()
  @RequirePermissions('loans.create')
  create(@Body() dto: CreateLoanApplicationDto, @CurrentUser() user: AuthUser) {
    return this.applications.create(dto, user);
  }

  @Patch(':id')
  @RequirePermissions('loans.create')
  update(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateLoanApplicationDto, @CurrentUser() user: AuthUser) {
    return this.applications.update(id, dto, user);
  }

  @Post(':id/submit')
  @HttpCode(200)
  @RequirePermissions('loans.create')
  submit(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: CommentDto, @CurrentUser() user: AuthUser) {
    return this.applications.submit(id, dto.comments, user);
  }

  @Post(':id/start-review')
  @HttpCode(200)
  @RequirePermissions('loans.review')
  startReview(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.applications.startReview(id, user);
  }

  @Post(':id/recommend')
  @HttpCode(200)
  @RequirePermissions('loans.review')
  recommend(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: RecommendDto, @CurrentUser() user: AuthUser) {
    return this.applications.recommend(id, dto, user);
  }

  @Post(':id/approve')
  @HttpCode(200)
  @RequirePermissions('loans.approve')
  approve(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ApproveDto, @CurrentUser() user: AuthUser) {
    return this.applications.approve(id, dto, user);
  }

  /** Requires loans.review or loans.approve (checked in the service). */
  @Post(':id/reject')
  @HttpCode(200)
  @RequirePermissions('loans.read')
  reject(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ReasonRequiredDto, @CurrentUser() user: AuthUser) {
    return this.applications.reject(id, dto.reason, user);
  }

  /** Requires loans.review or loans.approve (checked in the service). */
  @Post(':id/return')
  @HttpCode(200)
  @RequirePermissions('loans.read')
  returnForCorrection(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ReasonRequiredDto, @CurrentUser() user: AuthUser) {
    return this.applications.returnForCorrection(id, dto.reason, user);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @RequirePermissions('loans.create')
  cancel(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ReasonRequiredDto, @CurrentUser() user: AuthUser) {
    return this.applications.cancel(id, dto.reason, user);
  }
}
