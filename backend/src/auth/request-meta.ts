import type { Request } from 'express';
import type { RequestMeta } from '../common/interfaces/auth-user.interface.js';

export function requestMeta(req: Request & { id?: unknown }): RequestMeta {
  return {
    ip: req.ip,
    userAgent: req.get('user-agent') ?? undefined,
    requestId: typeof req.id === 'string' || typeof req.id === 'number' ? String(req.id) : undefined,
  };
}
