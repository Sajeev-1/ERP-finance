import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { ALL_PERMISSIONS } from '../permissions/permission.constants.js';
import { User } from '../users/schemas/user.schema.js';
import type { CreateRoleDto, UpdateRoleDto } from './dto/role.dto.js';
import { Role } from './schemas/role.schema.js';

@Injectable()
export class RolesService {
  constructor(
    @InjectModel(Role.name) private readonly model: Model<Role>,
    @InjectModel(User.name) private readonly users: Model<User>,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const roles = await this.model.find(NOT_DELETED).sort({ isSystem: -1, name: 1 }).lean().exec();
    const counts = await this.users
      .aggregate<{ _id: Types.ObjectId; count: number }>([
        { $match: { isDeleted: { $ne: true } } },
        { $unwind: '$roleIds' },
        { $group: { _id: '$roleIds', count: { $sum: 1 } } },
      ])
      .exec();
    const byRole = new Map(counts.map((c) => [String(c._id), c.count]));
    return roles.map((r) => ({ ...r, userCount: byRole.get(String(r._id)) ?? 0 }));
  }

  async findById(id: string) {
    const role = await this.model.findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED }).lean().exec();
    if (!role) throw new NotFoundException('Role not found');
    return role;
  }

  async create(dto: CreateRoleDto, user: AuthUser) {
    if (await this.model.exists({ code: dto.code, ...NOT_DELETED })) {
      throw new ConflictException(`Role code ${dto.code} already exists`);
    }
    const role = await this.model.create({
      ...dto,
      approvalLimitCents: dto.approvalLimitCents ?? 0,
      isSystem: false,
      createdBy: new Types.ObjectId(user.id),
    });
    await this.audit.record({ action: 'role.create', entity: 'roles', entityId: String(role._id), user, after: role.toObject() });
    return role.toObject();
  }

  async update(id: string, dto: UpdateRoleDto, user: AuthUser) {
    const role = await this.findById(id);
    if (role.isSystem && dto.code && dto.code !== role.code) {
      throw new BadRequestException('System role codes cannot be changed');
    }
    if (role.code === 'SUPER_ADMIN' && dto.permissions) {
      throw new BadRequestException('The Super Administrator role always holds every permission');
    }
    if (dto.code && dto.code !== role.code && (await this.model.exists({ code: dto.code, ...NOT_DELETED }))) {
      throw new ConflictException(`Role code ${dto.code} already exists`);
    }
    const updated = await this.model
      .findByIdAndUpdate(id, { $set: { ...dto, updatedBy: new Types.ObjectId(user.id) } }, { returnDocument: 'after' })
      .lean()
      .exec();
    await this.audit.record({ action: 'role.update', entity: 'roles', entityId: id, user, before: role, after: updated });
    return updated;
  }

  async remove(id: string, user: AuthUser) {
    const role = await this.findById(id);
    if (role.isSystem) throw new BadRequestException('System roles cannot be deleted');
    const assigned = await this.users.countDocuments({ roleIds: role._id, ...NOT_DELETED }).exec();
    if (assigned > 0) throw new BadRequestException(`Role is assigned to ${assigned} user(s); reassign them first`);
    await this.model
      .updateOne({ _id: role._id }, { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: new Types.ObjectId(user.id) } })
      .exec();
    await this.audit.record({ action: 'role.delete', entity: 'roles', entityId: id, user, before: role });
    return { deleted: true };
  }

  /** Validates role ids and returns the matching documents. */
  async resolve(ids: string[]) {
    const roles = await this.model
      .find({ _id: { $in: ids.map((i) => new Types.ObjectId(i)) }, ...NOT_DELETED })
      .lean()
      .exec();
    if (roles.length !== new Set(ids).size) throw new BadRequestException('One or more roles do not exist');
    return roles;
  }

  static permissionsFor(roles: Array<{ permissions: string[]; code: string }>): string[] {
    if (roles.some((r) => r.code === 'SUPER_ADMIN')) return [...ALL_PERMISSIONS];
    return [...new Set(roles.flatMap((r) => r.permissions))].filter((p) =>
      (ALL_PERMISSIONS as string[]).includes(p),
    );
  }
}
