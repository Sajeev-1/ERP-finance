import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { branchFilter } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser, RequestMeta } from '../common/interfaces/auth-user.interface.js';
import { parseDateOnly, addDaysUtc } from '../common/utils/dates.js';
import { escapeRegex } from '../common/utils/text.js';
import { redact } from '../common/utils/redact.js';
import type { AuditQueryDto } from './dto/audit-query.dto.js';
import { AuditLog } from './schemas/audit-log.schema.js';

export interface AuditEntry {
  action: string;
  entity?: string | null;
  entityId?: string | null;
  user?: Pick<AuthUser, 'id' | 'fullName' | 'email' | 'branchId'> | null;
  branchId?: string | Types.ObjectId | null;
  outcome?: 'SUCCESS' | 'FAILURE';
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown> | null;
  request?: RequestMeta & { method?: string; path?: string; statusCode?: number; durationMs?: number };
}

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(@InjectModel(AuditLog.name) private readonly model: Model<AuditLog>) {}

  /** Records an audit event. Pass a session to make it part of a business transaction. */
  async record(entry: AuditEntry, session?: ClientSession): Promise<void> {
    const doc = {
      action: entry.action,
      entity: entry.entity ?? null,
      entityId: entry.entityId ?? null,
      userId: entry.user?.id ? new Types.ObjectId(entry.user.id) : null,
      userName: entry.user?.fullName ?? null,
      userEmail: entry.user?.email ?? null,
      branchId: entry.branchId
        ? new Types.ObjectId(String(entry.branchId))
        : entry.user?.branchId
          ? new Types.ObjectId(entry.user.branchId)
          : null,
      outcome: entry.outcome ?? 'SUCCESS',
      method: entry.request?.method ?? null,
      path: entry.request?.path ?? null,
      statusCode: entry.request?.statusCode ?? null,
      ip: entry.request?.ip ?? null,
      userAgent: entry.request?.userAgent ?? null,
      requestId: entry.request?.requestId ?? null,
      durationMs: entry.request?.durationMs ?? null,
      before: entry.before ? (redact(entry.before) as Record<string, unknown>) : null,
      after: entry.after ? (redact(entry.after) as Record<string, unknown>) : null,
      metadata: entry.metadata ? (redact(entry.metadata) as Record<string, unknown>) : null,
    };
    await this.model.create([doc], { session });
  }

  /** Fire-and-forget variant for request logging; failures are logged, never thrown. */
  recordInBackground(entry: AuditEntry): void {
    this.record(entry).catch((err: unknown) =>
      this.logger.error({ err }, `Failed to write audit log for ${entry.action}`),
    );
  }

  async list(query: AuditQueryDto, user: AuthUser): Promise<PaginatedResult<AuditLog>> {
    const filter: Record<string, unknown> = { ...branchFilterForAudit(user, query.branchId) };
    if (query.userId) filter.userId = new Types.ObjectId(query.userId);
    if (query.entity) filter.entity = query.entity;
    if (query.entityId) filter.entityId = query.entityId;
    if (query.outcome) filter.outcome = query.outcome;
    if (query.action) filter.action = { $regex: escapeRegex(query.action), $options: 'i' };
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [{ action: rx }, { userName: rx }, { userEmail: rx }, { entityId: rx }, { path: rx }];
    }
    if (query.from || query.to) {
      const range: Record<string, Date> = {};
      if (query.from) range.$gte = parseDateOnly(query.from);
      if (query.to) range.$lt = addDaysUtc(parseDateOnly(query.to), 1);
      filter.createdAt = range;
    }
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .sort(buildSort(query.sort, ['createdAt', 'action', 'userName'], { createdAt: -1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items as AuditLog[], total, query.page, query.limit);
  }
}

/** Branch-restricted auditors only see events of their branches (plus their own system events). */
function branchFilterForAudit(user: AuthUser, requested?: string): Record<string, unknown> {
  const scope = branchFilter(user, requested);
  return Object.keys(scope).length ? scope : {};
}
