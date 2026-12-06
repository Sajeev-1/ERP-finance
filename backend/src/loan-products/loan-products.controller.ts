import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { CreateLoanProductDto, LoanProductQueryDto, UpdateLoanProductDto } from './dto/loan-product.dto.js';
import { LoanProductsService } from './loan-products.service.js';

@ApiTags('Loan products')
@ApiBearerAuth()
@Controller('loan-products')
export class LoanProductsController {
  constructor(private readonly products: LoanProductsService) {}

  @Get()
  @RequirePermissions('loanProducts.read')
  list(@Query() query: LoanProductQueryDto) {
    return this.products.list(query);
  }

  @Get(':id')
  @RequirePermissions('loanProducts.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string) {
    return this.products.findById(id);
  }

  @Post()
  @SkipAudit()
  @RequirePermissions('loanProducts.manage')
  create(@Body() dto: CreateLoanProductDto, @CurrentUser() user: AuthUser) {
    return this.products.create(dto, user);
  }

  @Patch(':id')
  @SkipAudit()
  @RequirePermissions('loanProducts.manage')
  update(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateLoanProductDto, @CurrentUser() user: AuthUser) {
    return this.products.update(id, dto, user);
  }
}
