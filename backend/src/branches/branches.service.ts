import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { assertBranchAccess } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { provinceOfDistrict } from '../common/sri-lanka.js';
import { parseDateOnly } from '../common/utils/dates.js';
import { escapeRegex } from '../common/utils/text.js';
import type { BranchQueryDto, CreateBranchDto, UpdateBranchDto } from './dto/branch.dto.js';
import { Branch } from './schemas/branch.schema.js';

@Injectable()
export class BranchesService {
  constructor(
    @InjectModel(Branch.name) private readonly model: Model<Branch>,
    private readonly audit: AuditService,
  ) {}

  async list(query: BranchQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED };
    if (!user.allBranches) filter._id = { $in: user.allowedBranchIds.map((id) => new Types.ObjectId(id)) };
    if (query.status) filter.status = query.status;
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [{ code: rx }, { name: rx }, { 'address.city': rx }];
    }
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .sort(buildSort(query.sort, ['code', 'name', 'createdAt'], { code: 1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('managerId', 'fullName email')
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  /** Minimal list of branches the user can access (branch switcher, dropdowns). */
  async accessible(user: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, status: 'ACTIVE' };
    if (!user.allBranches) filter._id = { $in: user.allowedBranchIds.map((id) => new Types.ObjectId(id)) };
    return this.model.find(filter).select('code name isHeadOffice').sort({ code: 1 }).lean().exec();
  }

  async findById(id: string, user?: AuthUser) {
    if (user) assertBranchAccess(user, id);
    const branch = await this.model
      .findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED })
      .populate('managerId', 'fullName email')
      .lean()
      .exec();
    if (!branch) throw new NotFoundException('Branch not found');
    return branch;
  }

  async getCode(id: string | Types.ObjectId): Promise<string> {
    const branch = await this.model.findById(id).select('code').lean().exec();
    if (!branch) throw new NotFoundException('Branch not found');
    return branch.code;
  }

  async create(dto: CreateBranchDto, user: AuthUser) {
    await this.assertCodeFree(dto.code);
    this.checkAddress(dto.address);
    const created = await this.model.create({
      ...dto,
      managerId: dto.managerId ? new Types.ObjectId(dto.managerId) : null,
      openedOn: dto.openedOn ? parseDateOnly(dto.openedOn) : null,
      createdBy: new Types.ObjectId(user.id),
    });
    await this.audit.record({ action: 'branch.create', entity: 'branches', entityId: String(created._id), user, after: created.toObject() });
    return created.toObject();
  }

  async update(id: string, dto: UpdateBranchDto, user: AuthUser) {
    const existing = await this.model.findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED }).lean().exec();
    if (!existing) throw new NotFoundException('Branch not found');
    if (dto.code && dto.code !== existing.code) {
      throw new BadRequestException('Branch code cannot be changed once created (it is used in document numbers)');
    }
    this.checkAddress(dto.address);
    const update: Record<string, unknown> = { ...dto, updatedBy: new Types.ObjectId(user.id) };
    if (dto.managerId !== undefined) update.managerId = dto.managerId ? new Types.ObjectId(dto.managerId) : null;
    if (dto.openedOn !== undefined) update.openedOn = dto.openedOn ? parseDateOnly(dto.openedOn) : null;
    const updated = await this.model
      .findByIdAndUpdate(id, { $set: update }, { returnDocument: 'after', runValidators: true })
      .lean()
      .exec();
    await this.audit.record({ action: 'branch.update', entity: 'branches', entityId: id, user, before: existing, after: updated });
    return updated;
  }

  private async assertCodeFree(code: string): Promise<void> {
    if (await this.model.exists({ code, ...NOT_DELETED })) {
      throw new ConflictException(`Branch code ${code} is already in use`);
    }
  }

  private checkAddress(address?: { district: string; province: string }): void {
    if (address && provinceOfDistrict(address.district) !== address.province) {
      throw new BadRequestException(`${address.district} district is not in ${address.province} province`);
    }
  }
}
