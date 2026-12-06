import { SetMetadata } from '@nestjs/common';
import { ALLOW_PENDING_PASSWORD_KEY } from '../constants.js';

/** Route stays reachable while the user is forced to change their password. */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD_KEY, true);
