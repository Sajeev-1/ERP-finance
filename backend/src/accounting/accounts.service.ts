import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { DEFAULT_CHART } from './default-chart.js';
import type { CreateAccountDto, UpdateAccountDto } from './dto/accounting.dto.js';
import { GlAccount } from './schemas/gl-account.schema.js';
import { JournalEntry } from './schemas/journal-entry.schema.js';

export type GlAccountLean = GlAccount & { _id: Types.ObjectId };

@Injectable()
export class AccountsService {
  constructor(
    @InjectModel(GlAccount.name) private readonly model: Model<GlAccount>,
    @InjectModel(JournalEntry.name) private readonly journals: Model<JournalEntry>,
    private readonly audit: AuditService,
  ) {}

  async list(opts: { includeInactive?: boolean } = {}) {
    const filter: Record<string, unknown> = { ...NOT_DELETED };
    if (!opts.includeInactive) filter.isActive = true;
    const accounts = await this.model.find(filter).sort({ code: 1 }).lean().exec();
    const codeById = new Map(accounts.map((a) => [String(a._id), a.code]));
    return accounts.map((a) => ({ ...a, parentCode: a.parentId ? (codeById.get(String(a.parentId)) ?? null) : null }));
  }

  /** Postable cash and bank accounts (payment source for disbursements and receipts). */
  cashAccounts() {
    return this.model
      .find({ ...NOT_DELETED, isActive: true, isGroup: false, isCashOrBank: true })
      .select('code name')
      .sort({ code: 1 })
      .lean()
      .exec();
  }

  async findById(id: string) {
    const account = await this.model.findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED }).lean().exec();
    if (!account) throw new NotFoundException('Account not found');
    return account;
  }

  /** Resolves postable accounts by code; throws if any is missing, inactive or a group. */
  async postableByCodes(codes: string[], session?: ClientSession): Promise<Map<string, GlAccountLean>> {
    const unique = [...new Set(codes)];
    const accounts = await this.model
      .find({ code: { $in: unique }, ...NOT_DELETED })
      .session(session ?? null)
      .lean()
      .exec();
    const map = new Map(accounts.map((a) => [a.code, a as GlAccountLean]));
    for (const code of unique) {
      const account = map.get(code);
      if (!account) throw new BadRequestException(`GL account ${code} does not exist`);
      if (!account.isActive) throw new BadRequestException(`GL account ${code} is inactive`);
      if (account.isGroup) throw new BadRequestException(`GL account ${code} is a group account and cannot be posted to`);
    }
    return map;
  }

  async postableByIds(ids: string[], session?: ClientSession): Promise<Map<string, GlAccountLean>> {
    const accounts = await this.model
      .find({ _id: { $in: ids.map((i) => new Types.ObjectId(i)) }, ...NOT_DELETED })
      .session(session ?? null)
      .lean()
      .exec();
    const map = new Map(accounts.map((a) => [String(a._id), a as GlAccountLean]));
    for (const id of ids) {
      const account = map.get(id);
      if (!account) throw new BadRequestException(`GL account ${id} does not exist`);
      if (!account.isActive || account.isGroup) throw new BadRequestException(`GL account ${account.code} cannot be posted to`);
    }
    return map;
  }

  async create(dto: CreateAccountDto, user: AuthUser) {
    if (await this.model.exists({ code: dto.code, ...NOT_DELETED })) throw new ConflictException(`Account code ${dto.code} already exists`);
    let parentId: Types.ObjectId | null = null;
    if (dto.parentId) {
      const parent = await this.findById(dto.parentId);
      if (!parent.isGroup) throw new BadRequestException('The parent account must be a group account');
      if (parent.type !== dto.type) throw new BadRequestException(`The parent account is of type ${parent.type}`);
      parentId = parent._id;
    }
    const created = await this.model.create({ ...dto, parentId, isSystem: false, createdBy: new Types.ObjectId(user.id) });
    await this.audit.record({ action: 'gl-account.create', entity: 'gl-accounts', entityId: String(created._id), user, after: created.toObject() });
    return created.toObject();
  }

  async update(id: string, dto: UpdateAccountDto, user: AuthUser) {
    const account = await this.findById(id);
    if (dto.isGroup !== undefined && dto.isGroup !== account.isGroup) {
      const used = await this.journals.exists({ 'lines.accountId': account._id });
      if (used) throw new BadRequestException('Accounts with postings cannot be converted to/from a group');
    }
    const updated = await this.model
      .findByIdAndUpdate(id, { $set: { ...dto, updatedBy: new Types.ObjectId(user.id) } }, { returnDocument: 'after' })
      .lean()
      .exec();
    await this.audit.record({ action: 'gl-account.update', entity: 'gl-accounts', entityId: id, user, before: account, after: updated });
    return updated;
  }

  /** Inserts missing default accounts (never modifies existing ones). */
  async seedDefaults(): Promise<{ created: number }> {
    let created = 0;
    for (const seed of DEFAULT_CHART) {
      const res = await this.model
        .updateOne(
          { code: seed.code, isDeleted: false },
          {
            $setOnInsert: {
              code: seed.code,
              name: seed.name,
              type: seed.type,
              isGroup: seed.isGroup ?? false,
              isCashOrBank: seed.isCashOrBank ?? false,
              isSystem: true,
              isActive: true,
              isDeleted: false,
              description: '',
            },
          },
          { upsert: true },
        )
        .exec();
      created += res.upsertedCount;
    }
    for (const seed of DEFAULT_CHART.filter((s) => s.parent)) {
      const parent = await this.model.findOne({ code: seed.parent, isDeleted: false }).select('_id').lean().exec();
      if (parent) await this.model.updateOne({ code: seed.code, isDeleted: false, parentId: null }, { $set: { parentId: parent._id } }).exec();
    }
    return { created };
  }
}
