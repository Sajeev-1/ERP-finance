import { applyDecorators, SetMetadata, type ExecutionContext } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { createHash } from 'node:crypto';

/**
 * Two throttlers are registered:
 *  - `default`: per client IP, on every route.
 *  - `credentials`: per client IP **and** account, only on routes marked with
 *    `@CredentialThrottle()`. It slows password guessing against one account
 *    without locking out a whole branch office that shares one public IP.
 */
export const CREDENTIALS_THROTTLER = 'credentials';
const CREDENTIAL_ROUTE = 'erp:credential-throttle';

export const CredentialThrottle = (limit: number, ttl = 60_000) =>
  applyDecorators(SetMetadata(CREDENTIAL_ROUTE, true), Throttle({ [CREDENTIALS_THROTTLER]: { limit, ttl } }));

export const isCredentialRoute = (context: ExecutionContext): boolean =>
  Reflect.getMetadata(CREDENTIAL_ROUTE, context.getHandler()) === true;

/** IP plus the account being used: the submitted e-mail, or the bearer token for signed-in routes. */
export function credentialTracker(req: Record<string, unknown>): string {
  const email = (req.body as { email?: unknown } | undefined)?.email;
  const auth = (req.headers as Record<string, unknown> | undefined)?.authorization;
  const account =
    typeof email === 'string'
      ? email.trim().toLowerCase().slice(0, 254)
      : typeof auth === 'string'
        ? createHash('sha256').update(auth).digest('base64url').slice(0, 24)
        : '';
  return `${typeof req.ip === 'string' ? req.ip : 'unknown'}|${account}`;
}
