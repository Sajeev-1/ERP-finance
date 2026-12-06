import {
  HttpException,
  Injectable,
  type CallHandler,
  type ExecutionContext,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { catchError, tap, throwError, type Observable } from 'rxjs';
import { AUDIT_SKIP_KEY, IS_PUBLIC_KEY } from '../common/constants.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { AuditService } from './audit.service.js';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const METHOD_VERB: Record<string, string> = { POST: 'create', PUT: 'update', PATCH: 'update', DELETE: 'delete' };

/**
 * Automatically records every authenticated mutating request (who, what,
 * when, where from, outcome). Domain services add richer before/after events
 * through AuditService.record().
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly audit: AuditService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<Request & { user?: AuthUser; id?: string }>();
    const targets = [context.getHandler(), context.getClass()];
    if (
      !MUTATING.has(req.method) ||
      this.reflector.getAllAndOverride<boolean>(AUDIT_SKIP_KEY, targets) ||
      this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)
    ) {
      return next.handle();
    }

    const started = Date.now();
    const routePath: string = (req.route as { path?: string } | undefined)?.path ?? req.path;
    const { entity, action } = describeRoute(req.method, routePath);
    const base = {
      action,
      entity,
      user: req.user ?? null,
      metadata: { body: req.body as unknown, params: req.params },
    };
    const requestMeta = (statusCode: number) => ({
      method: req.method,
      path: req.originalUrl.split('?')[0],
      statusCode,
      ip: req.ip,
      userAgent: req.get('user-agent') ?? undefined,
      requestId: req.id ? String(req.id) : undefined,
      durationMs: Date.now() - started,
    });

    return next.handle().pipe(
      tap((result) => {
        const id =
          (req.params?.id as string | undefined) ??
          ((result as { _id?: unknown } | null)?._id ? String((result as { _id: unknown })._id) : null);
        this.audit.recordInBackground({ ...base, entityId: id, request: requestMeta(200) });
      }),
      catchError((err: unknown) => {
        const status = err instanceof HttpException ? err.getStatus() : 500;
        this.audit.recordInBackground({
          ...base,
          entityId: (req.params?.id as string | undefined) ?? null,
          outcome: 'FAILURE',
          metadata: { ...base.metadata, error: err instanceof Error ? err.message : String(err) },
          request: requestMeta(status),
        });
        return throwError(() => err);
      }),
    );
  }
}

/** "/api/v1/loan-applications/:id/approve" + POST → entity loan-applications, action loan-applications.approve */
export function describeRoute(method: string, routePath: string): { entity: string; action: string } {
  const segments = routePath
    .split('/')
    .filter(Boolean)
    .filter((s) => !/^api$|^v\d+$/.test(s));
  const entity = segments[0] ?? 'unknown';
  const staticTail = [...segments].reverse().find((s) => !s.startsWith(':'));
  const verb = staticTail && staticTail !== entity ? staticTail : (METHOD_VERB[method] ?? method.toLowerCase());
  return { entity, action: `${entity}.${verb}` };
}
