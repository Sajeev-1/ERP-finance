import { Body, Controller, Delete, Get, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser } from '../common/decorators/current-user.decorator.js';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { SkipAudit } from '../common/decorators/skip-audit.decorator.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe.js';
import { CreateRoleDto, UpdateRoleDto } from './dto/role.dto.js';
import { RolesService } from './roles.service.js';

@ApiTags('Roles')
@ApiBearerAuth()
@Controller('roles')
export class RolesController {
  constructor(private readonly roles: RolesService) {}

  @Get()
  @RequirePermissions('roles.read')
  list() {
    return this.roles.list();
  }

  @Get(':id')
  @RequirePermissions('roles.read')
  findOne(@Param('id', ParseObjectIdPipe) id: string) {
    return this.roles.findById(id);
  }

  @Post()
  @SkipAudit()
  @RequirePermissions('roles.manage')
  create(@Body() dto: CreateRoleDto, @CurrentUser() user: AuthUser) {
    return this.roles.create(dto, user);
  }

  @Patch(':id')
  @SkipAudit()
  @RequirePermissions('roles.manage')
  update(@Param('id', ParseObjectIdPipe) id: string, @Body() dto: UpdateRoleDto, @CurrentUser() user: AuthUser) {
    return this.roles.update(id, dto, user);
  }

  @Delete(':id')
  @SkipAudit()
  @RequirePermissions('roles.manage')
  remove(@Param('id', ParseObjectIdPipe) id: string, @CurrentUser() user: AuthUser) {
    return this.roles.remove(id, user);
  }
}
