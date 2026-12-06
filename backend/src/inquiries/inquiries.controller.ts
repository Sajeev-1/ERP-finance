import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiQuery, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { AddFollowUpDto, ConvertInquiryDto, CreateInquiryDto, InquiryQueryDto, SetInquiryStatusDto, UpdateInquiryDto } from './dto/inquiry.dto.js';
import { InquiriesService } from './inquiries.service.js';

@ApiTags('Front office — inquiries')
@ApiBearerAuth()
@Controller('inquiries')
export class InquiriesController {
  constructor(private readonly inquiries: InquiriesService) {}

  @Get()
  @RequirePermissions('inquiries.read')
  list(@Query() query: InquiryQueryDto, @CurrentUser() user: AuthUser) {
    return this.inquiries.list(query, user);
  }

  @Get('stats')
  @ApiQuery({ name: 'branchId', required: false })
  @RequirePermissions('inquiries.read')
  stats(@CurrentUser() user: AuthUser, @Query('branchId') branchId?: string) {
    return this.inquiries.stats(user, branchId || undefined);
  }

  @Get(':id')
  @RequirePermissions('inquiries.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.inquiries.findById(id, user);
  }

  @Post()
  @SkipAudit()
  @RequirePermissions('inquiries.manage')
  create(@Body() dto: CreateInquiryDto, @CurrentUser() user: AuthUser) {
    return this.inquiries.create(dto, user);
  }

  @Patch(':id')
  @SkipAudit()
  @RequirePermissions('inquiries.manage')
  update(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateInquiryDto, @CurrentUser() user: AuthUser) {
    return this.inquiries.update(id, dto, user);
  }

  @Post(':id/follow-ups')
  @RequirePermissions('inquiries.manage')
  addFollowUp(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: AddFollowUpDto, @CurrentUser() user: AuthUser) {
    return this.inquiries.addFollowUp(id, dto, user);
  }

  @Post(':id/status')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('inquiries.manage')
  setStatus(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: SetInquiryStatusDto, @CurrentUser() user: AuthUser) {
    return this.inquiries.setStatus(id, dto.status, dto.reason, user);
  }

  @Post(':id/convert')
  @SkipAudit()
  @RequirePermissions('inquiries.manage', 'customers.create')
  convert(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: ConvertInquiryDto, @CurrentUser() user: AuthUser) {
    return this.inquiries.convert(id, dto, user);
  }
}
