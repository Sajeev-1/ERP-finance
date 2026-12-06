import { SetMetadata } from '@nestjs/common';
import { AUDIT_SKIP_KEY } from '../constants.js';

/** Excludes a mutating route from the automatic request audit (it records its own events). */
export const SkipAudit = () => SetMetadata(AUDIT_SKIP_KEY, true);
