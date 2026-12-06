import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import { PaginationQueryDto } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { CustomersService } from './customers.service.js';
import {
  CreateCustomerDto,
  CreateInteractionDto,
  CustomerQueryDto,
  DuplicateCheckQueryDto,
  KycRemarksDto,
  SetCustomerStatusDto,
  SubmitKycDto,
  UpdateCustomerDto,
  VerifyKycDto,
} from './dto/customer.dto.js';

@ApiTags('Customers & KYC')
@ApiBearerAuth()
@Controller('customers')
export class CustomersController {
  constructor(private readonly customers: CustomersService) {}

  @Get()
  @RequirePermissions('customers.read')
  list(@Query() query: CustomerQueryDto, @CurrentUser() user: AuthUser) {
    return this.customers.list(query, user);
  }

  @Get('duplicates')
  @RequirePermissions('customers.read')
  duplicates(@Query() query: DuplicateCheckQueryDto, @CurrentUser() user: AuthUser) {
    return this.customers.findDuplicates(query, user);
  }

  @Get(':id')
  @RequirePermissions('customers.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.customers.findById(id, user);
  }

  @Post()
  @SkipAudit()
  @RequirePermissions('customers.create')
  create(@Body() dto: CreateCustomerDto, @CurrentUser() user: AuthUser) {
    return this.customers.create(dto, user);
  }

  @Patch(':id')
  @SkipAudit()
  @RequirePermissions('customers.update')
  update(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateCustomerDto, @CurrentUser() user: AuthUser) {
    return this.customers.update(id, dto, user);
  }

  @Post(':id/status')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('customers.update')
  setStatus(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: SetCustomerStatusDto, @CurrentUser() user: AuthUser) {
    return this.customers.setStatus(id, dto.status, dto.reason, user);
  }

  @Get(':id/kyc/requirements')
  @RequirePermissions('customers.read')
  kycRequirements(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.customers.kycRequirements(id, user);
  }

  @Get(':id/kyc/history')
  @RequirePermissions('customers.read')
  kycHistory(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.customers.kycHistory(id, user);
  }

  @Post(':id/kyc/submit')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('customers.update')
  submitKyc(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: SubmitKycDto, @CurrentUser() user: AuthUser) {
    return this.customers.submitKyc(id, dto.remarks, user);
  }

  @Post(':id/kyc/verify')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('kyc.verify')
  verifyKyc(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: VerifyKycDto, @CurrentUser() user: AuthUser) {
    return this.customers.verifyKyc(id, dto, user);
  }

  @Post(':id/kyc/reject')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('kyc.verify')
  rejectKyc(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: KycRemarksDto, @CurrentUser() user: AuthUser) {
    return this.customers.rejectKyc(id, dto.remarks, user);
  }

  @Get(':id/interactions')
  @RequirePermissions('customers.read')
  interactions(@Param('id', ParseObjectIdPipe) id: string, @Query() query: PaginationQueryDto, @CurrentUser() user: AuthUser) {
    return this.customers.listInteractions(id, query, user);
  }

  @Post(':id/interactions')
  @RequirePermissions('customers.update')
  addInteraction(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: CreateInteractionDto, @CurrentUser() user: AuthUser) {
    return this.customers.addInteraction(id, dto, user);
  }
}
