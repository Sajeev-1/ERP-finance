import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator.js';
import { PERMISSION_CATALOGUE, permissionEntries } from './permission.constants.js';

@ApiTags('Permissions')
@ApiBearerAuth()
@Controller('permissions')
export class PermissionsController {
  /** The permission catalogue grouped by module (used by the role editor). */
  @Get()
  @RequirePermissions('roles.read')
  catalogue() {
    return Object.entries(PERMISSION_CATALOGUE).map(([module, group]) => ({
      module,
      permissions: Object.entries(group).map(([key, description]) => ({ key, description })),
    }));
  }

  @Get('flat')
  @RequirePermissions('roles.read')
  flat() {
    return permissionEntries();
  }
}
