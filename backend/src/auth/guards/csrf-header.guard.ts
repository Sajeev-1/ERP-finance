import { ForbiddenException, Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/**
 * Cookie-authenticated endpoints (refresh / logout) additionally require the
 * custom `X-Requested-With: XMLHttpRequest` header. Browsers cannot send it
 * cross-origin without a CORS preflight, which our allow-list rejects.
 */
@Injectable()
export class CsrfHeaderGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    if (req.get('x-requested-with') !== 'XMLHttpRequest') {
      throw new ForbiddenException({ message: 'Missing anti-CSRF header', code: 'CSRF_HEADER_MISSING' });
    }
    return true;
  }
}
