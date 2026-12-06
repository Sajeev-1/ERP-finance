import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { PaginatedResult, skipFor, type PaginationQueryDto } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { Role } from '../roles/schemas/role.schema.js';
import { User } from '../users/schemas/user.schema.js';
import { Notification, type NotificationLevel } from './schemas/notification.schema.js';

export interface NotificationPayload {
  type: string;
  title: string;
  message?: string;
  level?: NotificationLevel;
  link?: string | null;
}

/**
 * Delivery channel abstraction. In-app notifications are stored in MongoDB;
 * SMS / e-mail channels can implement this interface in a later phase.
 */
export interface NotificationChannel {
  readonly name: string;
  send(userIds: string[], payload: NotificationPayload): Promise<void>;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    @InjectModel(Notification.name) private readonly model: Model<Notification>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Role.name) private readonly roles: Model<Role>,
  ) {}

  async notifyUsers(userIds: Array<string | Types.ObjectId | null | undefined>, payload: NotificationPayload): Promise<void> {
    const unique = [...new Set(userIds.filter(Boolean).map(String))];
    if (!unique.length) return;
    await this.model.insertMany(
      unique.map((id) => ({
        userId: new Types.ObjectId(id),
        type: payload.type,
        title: payload.title,
        message: payload.message ?? '',
        level: payload.level ?? 'INFO',
        link: payload.link ?? null,
      })),
    );
  }

  /**
   * Notifies every active user holding `permission` who can see `branchId`
   * (users of that branch, or roles with company-wide access).
   */
  async notifyByPermission(
    permission: string,
    branchId: string | Types.ObjectId | null,
    payload: NotificationPayload,
    options: { excludeUserIds?: string[]; roleCodes?: string[] } = {},
  ): Promise<void> {
    const roleFilter: Record<string, unknown> = { permissions: permission, isDeleted: { $ne: true } };
    if (options.roleCodes?.length) roleFilter.code = { $in: options.roleCodes };
    const roles = await this.roles.find(roleFilter).select('_id permissions').lean().exec();
    if (!roles.length) return;
    const roleIds = roles.map((r) => r._id);
    const allBranchRoleIds = roles.filter((r) => r.permissions.includes('branches.all')).map((r) => r._id);
    const branchOid = branchId ? new Types.ObjectId(String(branchId)) : null;
    const filter: Record<string, unknown> = {
      status: 'ACTIVE',
      isDeleted: { $ne: true },
      roleIds: { $in: roleIds },
    };
    if (branchOid) {
      filter.$or = [{ branchId: branchOid }, { allowedBranchIds: branchOid }, { roleIds: { $in: allBranchRoleIds } }];
    }
    const recipients = await this.users.find(filter).select('_id').lean().exec();
    const exclude = new Set(options.excludeUserIds ?? []);
    await this.notifyUsers(
      recipients.map((u) => String(u._id)).filter((id) => !exclude.has(id)),
      payload,
    );
  }

  /** Never lets a notification failure break the business operation that triggered it. */
  safely(task: Promise<void>, context: string): void {
    task.catch((err: unknown) => this.logger.warn({ err }, `Notification failed: ${context}`));
  }

  async listForUser(user: AuthUser, query: PaginationQueryDto & { unreadOnly?: boolean }) {
    const filter: Record<string, unknown> = { userId: new Types.ObjectId(user.id) };
    if (query.unreadOnly) filter.readAt = null;
    const [items, total] = await Promise.all([
      this.model.find(filter).sort({ createdAt: -1 }).skip(skipFor(query)).limit(query.limit).lean().exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  async unreadCount(user: AuthUser): Promise<{ count: number }> {
    const count = await this.model.countDocuments({ userId: new Types.ObjectId(user.id), readAt: null }).exec();
    return { count };
  }

  async markRead(user: AuthUser, id: string) {
    const doc = await this.model
      .findOneAndUpdate(
        { _id: new Types.ObjectId(id), userId: new Types.ObjectId(user.id) },
        { $set: { readAt: new Date() } },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    if (!doc) throw new NotFoundException('Notification not found');
    return doc;
  }

  async markAllRead(user: AuthUser): Promise<{ updated: number }> {
    const res = await this.model
      .updateMany({ userId: new Types.ObjectId(user.id), readAt: null }, { $set: { readAt: new Date() } })
      .exec();
    return { updated: res.modifiedCount };
  }
}
