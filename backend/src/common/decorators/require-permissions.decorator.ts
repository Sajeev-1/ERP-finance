import { SetMetadata } from '@nestjs/common';
import { PERMISSIONS_KEY } from '../constants.js';
import type { PermissionKey } from '../../permissions/permission.constants.js';

/** The caller must hold ALL listed permissions. */
export const RequirePermissions = (...permissions: PermissionKey[]) =>
  SetMetadata(PERMISSIONS_KEY, permissions);
