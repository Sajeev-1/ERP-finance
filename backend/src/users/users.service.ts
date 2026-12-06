import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { RefreshToken } from '../auth/schemas/refresh-token.schema.js';
import { assertBranchAccess, branchFilter } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { PasswordService } from '../common/security/password.service.js';
import { escapeRegex } from '../common/utils/text.js';
import { Role } from '../roles/schemas/role.schema.js';
import { RolesService } from '../roles/roles.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CreateUserDto, UpdateUserDto, UserLookupQueryDto, UserQueryDto } from './dto/user.dto.js';
import { User } from './schemas/user.schema.js';

const POPULATE_ROLES = { path: 'roleIds', select: 'code name approvalLimitCents' };
const POPULATE_BRANCH = { path: 'branchId', select: 'code name' };

@Injectable()
export class UsersService {
  constructor(
    @InjectModel(User.name) private readonly model: Model<User>,
    @InjectModel(Role.name) private readonly roleModel: Model<Role>,
    @InjectModel(RefreshToken.name) private readonly tokens: Model<RefreshToken>,
    private readonly roles: RolesService,
    private readonly passwords: PasswordService,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  async list(query: UserQueryDto, actor: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, ...branchFilter(actor, query.branchId) };
    if (query.status) filter.status = query.status;
    if (query.roleId) filter.roleIds = new Types.ObjectId(query.roleId);
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [{ fullName: rx }, { email: rx }, { employeeCode: rx }];
    }
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .sort(buildSort(query.sort, ['fullName', 'email', 'createdAt', 'lastLoginAt'], { fullName: 1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate(POPULATE_ROLES)
        .populate(POPULATE_BRANCH)
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  /** Lightweight active-user list for assignment dropdowns. */
  async lookup(query: UserLookupQueryDto, actor: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, status: 'ACTIVE' };
    if (query.permission) {
      const roleIds = (await this.roleModel.find({ permissions: query.permission, ...NOT_DELETED }).select('_id').lean().exec()).map((r) => r._id);
      const superAdmin = await this.roleModel.findOne({ code: 'SUPER_ADMIN' }).select('_id').lean().exec();
      if (superAdmin) roleIds.push(superAdmin._id);
      filter.roleIds = { $in: roleIds };
    }
    const branchId = query.branchId ?? (actor.allBranches ? undefined : actor.branchId);
    if (branchId) {
      assertBranchAccess(actor, branchId);
      const oid = new Types.ObjectId(branchId);
      filter.$or = [{ branchId: oid }, { allowedBranchIds: oid }];
    }
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$and = [{ $or: [{ fullName: rx }, { email: rx }, { employeeCode: rx }] }];
    }
    return this.model.find(filter).select('fullName email employeeCode designation branchId').sort({ fullName: 1 }).limit(100).lean().exec();
  }

  async findById(id: string, actor?: AuthUser) {
    const user = await this.model
      .findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED })
      .populate(POPULATE_ROLES)
      .populate(POPULATE_BRANCH)
      .populate({ path: 'allowedBranchIds', select: 'code name' })
      .lean()
      .exec();
    if (!user) throw new NotFoundException('User not found');
    if (actor) assertBranchAccess(actor, String((user.branchId as unknown as { _id: unknown })._id));
    return user;
  }

  async create(dto: CreateUserDto, actor: AuthUser) {
    await this.assertAssignable(dto.roleIds, dto.branchId, dto.allowedBranchIds ?? [], actor);
    if (await this.model.exists({ email: dto.email, ...NOT_DELETED })) {
      throw new ConflictException('A user with this e-mail already exists');
    }
    const { passwordMinLength } = await this.settings.section('security');
    let temporaryPassword: string | undefined;
    let password = dto.password;
    if (password) {
      this.passwords.assertPolicy(password, passwordMinLength, { email: dto.email });
    } else {
      temporaryPassword = this.passwords.generateTemporary(Math.max(14, passwordMinLength));
      password = temporaryPassword;
    }
    const created = await this.model.create({
      email: dto.email,
      fullName: dto.fullName,
      employeeCode: dto.employeeCode ?? null,
      phone: dto.phone ?? null,
      designation: dto.designation ?? null,
      roleIds: dto.roleIds.map((r) => new Types.ObjectId(r)),
      branchId: new Types.ObjectId(dto.branchId),
      allowedBranchIds: (dto.allowedBranchIds ?? []).map((b) => new Types.ObjectId(b)),
      passwordHash: await this.passwords.hash(password),
      mustChangePassword: true,
      createdBy: new Types.ObjectId(actor.id),
    });
    await this.audit.record({
      action: 'user.create',
      entity: 'users',
      entityId: String(created._id),
      user: actor,
      after: created.toJSON(),
    });
    return { user: await this.findById(String(created._id)), temporaryPassword };
  }

  async update(id: string, dto: UpdateUserDto, actor: AuthUser) {
    const existing = await this.findById(id, actor);
    const isSelf = id === actor.id;
    if (isSelf && dto.roleIds) throw new ForbiddenException('You cannot change your own roles');
    const roleIds = dto.roleIds ?? (existing.roleIds as unknown as Array<{ _id: Types.ObjectId }>).map((r) => String(r._id));
    const branchId = dto.branchId ?? String((existing.branchId as unknown as { _id: Types.ObjectId })._id);
    if (dto.roleIds || dto.branchId || dto.allowedBranchIds) {
      await this.assertAssignable(roleIds, branchId, dto.allowedBranchIds ?? [], actor);
    }
    if (dto.roleIds) await this.assertSuperAdminRemains(id, dto.roleIds);

    const update: Record<string, unknown> = { updatedBy: new Types.ObjectId(actor.id) };
    for (const key of ['fullName', 'employeeCode', 'phone', 'designation'] as const) {
      if (dto[key] !== undefined) update[key] = dto[key];
    }
    if (dto.roleIds) update.roleIds = dto.roleIds.map((r) => new Types.ObjectId(r));
    if (dto.branchId) update.branchId = new Types.ObjectId(dto.branchId);
    if (dto.allowedBranchIds) update.allowedBranchIds = dto.allowedBranchIds.map((b) => new Types.ObjectId(b));
    await this.model.updateOne({ _id: existing._id }, { $set: update }).exec();
    const after = await this.findById(id);
    await this.audit.record({ action: 'user.update', entity: 'users', entityId: id, user: actor, before: existing, after });
    return after;
  }

  async setStatus(id: string, status: 'ACTIVE' | 'INACTIVE', actor: AuthUser) {
    if (id === actor.id) throw new BadRequestException('You cannot change your own status');
    const existing = await this.findById(id, actor);
    if (status === 'INACTIVE') await this.assertSuperAdminRemains(id, []);
    await this.model.updateOne({ _id: existing._id }, { $set: { status, updatedBy: new Types.ObjectId(actor.id) } }).exec();
    if (status === 'INACTIVE') await this.revokeSessions(id, 'user-deactivated');
    await this.audit.record({ action: `user.${status === 'ACTIVE' ? 'activate' : 'deactivate'}`, entity: 'users', entityId: id, user: actor });
    return this.findById(id);
  }

  async unlock(id: string, actor: AuthUser) {
    const existing = await this.findById(id, actor);
    await this.model.updateOne({ _id: existing._id }, { $set: { lockedUntil: null, failedLoginCount: 0 } }).exec();
    await this.audit.record({ action: 'user.unlock', entity: 'users', entityId: id, user: actor });
    return this.findById(id);
  }

  async resetPassword(id: string, actor: AuthUser) {
    const existing = await this.findById(id, actor);
    const { passwordMinLength } = await this.settings.section('security');
    const temporaryPassword = this.passwords.generateTemporary(Math.max(14, passwordMinLength));
    await this.model
      .updateOne(
        { _id: existing._id },
        {
          $set: {
            passwordHash: await this.passwords.hash(temporaryPassword),
            mustChangePassword: true,
            passwordChangedAt: new Date(),
            failedLoginCount: 0,
            lockedUntil: null,
          },
        },
      )
      .exec();
    await this.revokeSessions(id, 'password-reset');
    await this.audit.record({ action: 'user.reset-password', entity: 'users', entityId: id, user: actor });
    return { temporaryPassword };
  }

  async revokeSessions(userId: string, reason: string): Promise<void> {
    await this.tokens
      .updateMany(
        { userId: new Types.ObjectId(userId), revokedAt: null },
        { $set: { revokedAt: new Date(), revokedReason: reason } },
      )
      .exec();
  }

  /**
   * Prevents privilege escalation: an actor may only grant roles whose
   * permissions they hold themselves, and only for branches they can access.
   */
  private async assertAssignable(roleIds: string[], branchId: string, allowedBranchIds: string[], actor: AuthUser) {
    const roles = await this.roles.resolve(roleIds);
    const isSuperAdmin = actor.roleCodes.includes('SUPER_ADMIN');
    if (!isSuperAdmin) {
      if (roles.some((r) => r.code === 'SUPER_ADMIN')) {
        throw new ForbiddenException('Only a Super Administrator can grant the Super Administrator role');
      }
      const granted = new Set(actor.permissions);
      const excess = RolesService.permissionsFor(roles).filter((p) => !granted.has(p));
      if (excess.length) {
        throw new ForbiddenException({ message: 'You cannot grant permissions you do not hold', errors: excess });
      }
    }
    assertBranchAccess(actor, branchId);
    allowedBranchIds.forEach((b) => assertBranchAccess(actor, b));
  }

  private async assertSuperAdminRemains(userId: string, newRoleIds: string[]) {
    const superAdmin = await this.roleModel.findOne({ code: 'SUPER_ADMIN', ...NOT_DELETED }).select('_id').lean().exec();
    if (!superAdmin) return;
    const keepsRole = newRoleIds.includes(String(superAdmin._id));
    const target = await this.model.findById(userId).select('roleIds').lean().exec();
    const hadRole = target?.roleIds.some((r) => String(r) === String(superAdmin._id));
    if (!hadRole || keepsRole) return;
    const others = await this.model
      .countDocuments({ _id: { $ne: new Types.ObjectId(userId) }, roleIds: superAdmin._id, status: 'ACTIVE', ...NOT_DELETED })
      .exec();
    if (others === 0) throw new BadRequestException('At least one active Super Administrator must remain');
  }
}
