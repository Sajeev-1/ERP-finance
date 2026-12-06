import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { CreateUserDto, SetUserStatusDto, UpdateUserDto, UserLookupQueryDto, UserQueryDto } from './dto/user.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  @RequirePermissions('users.read')
  list(@Query() query: UserQueryDto, @CurrentUser() user: AuthUser) {
    return this.users.list(query, user);
  }

  /** Active users for assignment dropdowns (officers, approvers). */
  @Get('lookup')
  lookup(@Query() query: UserLookupQueryDto, @CurrentUser() user: AuthUser) {
    return this.users.lookup(query, user);
  }

  @Get(':id')
  @RequirePermissions('users.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.users.findById(id, user);
  }

  @Post()
  @SkipAudit()
  @RequirePermissions('users.manage')
  create(@Body() dto: CreateUserDto, @CurrentUser() user: AuthUser) {
    return this.users.create(dto, user);
  }

  @Patch(':id')
  @SkipAudit()
  @RequirePermissions('users.manage')
  update(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateUserDto, @CurrentUser() user: AuthUser) {
    return this.users.update(id, dto, user);
  }

  @Post(':id/status')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('users.manage')
  setStatus(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: SetUserStatusDto, @CurrentUser() user: AuthUser) {
    return this.users.setStatus(id, dto.status, user);
  }

  @Post(':id/unlock')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('users.manage')
  unlock(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.users.unlock(id, user);
  }

  @Post(':id/reset-password')
  @HttpCode(200)
  @SkipAudit()
  @RequirePermissions('users.manage')
  resetPassword(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.users.resetPassword(id, user);
  }
}
