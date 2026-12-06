import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { AccountsService } from '../accounting/accounts.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { escapeRegex } from '../common/utils/text.js';
import type { CreateLoanProductDto, LoanProductQueryDto, UpdateLoanProductDto } from './dto/loan-product.dto.js';
import { LoanProduct } from './schemas/loan-product.schema.js';

export type LoanProductLean = LoanProduct & { _id: Types.ObjectId };

@Injectable()
export class LoanProductsService {
  constructor(
    @InjectModel(LoanProduct.name) private readonly model: Model<LoanProduct>,
    private readonly accounts: AccountsService,
    private readonly audit: AuditService,
  ) {}

  async list(query: LoanProductQueryDto) {
    const filter: Record<string, unknown> = { ...NOT_DELETED };
    if (query.activeOnly) filter.isActive = true;
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [{ code: rx }, { name: rx }];
    }
    const [items, total] = await Promise.all([
      this.model.find(filter).sort(buildSort(query.sort, ['code', 'name', 'createdAt', 'annualInterestRate'], { code: 1 })).skip(skipFor(query)).limit(query.limit).lean().exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  async findById(id: string | Types.ObjectId, session?: ClientSession): Promise<LoanProductLean> {
    const product = await this.model
      .findOne({ _id: new Types.ObjectId(String(id)), ...NOT_DELETED })
      .session(session ?? null)
      .lean()
      .exec();
    if (!product) throw new NotFoundException('Loan product not found');
    return product as LoanProductLean;
  }

  async create(dto: CreateLoanProductDto, user: AuthUser) {
    this.validateRanges(dto);
    await this.validateGlCodes(dto.glMapping);
    if (await this.model.exists({ code: dto.code, ...NOT_DELETED })) throw new ConflictException(`Product code ${dto.code} already exists`);
    const product = await this.model.create({ ...dto, createdBy: new Types.ObjectId(user.id) });
    await this.audit.record({ action: 'loan-product.create', entity: 'loan-products', entityId: String(product._id), user, after: product.toObject() });
    return product.toObject();
  }

  async update(id: string, dto: UpdateLoanProductDto, user: AuthUser) {
    const existing = await this.findById(id);
    this.validateRanges({ ...existing, ...dto });
    await this.validateGlCodes(dto.glMapping);
    // Terms are snapshotted into applications and loans, so edits never change existing contracts.
    const updated = await this.model
      .findByIdAndUpdate(id, { $set: { ...dto, updatedBy: new Types.ObjectId(user.id) } }, { returnDocument: 'after', runValidators: true })
      .lean()
      .exec();
    await this.audit.record({ action: 'loan-product.update', entity: 'loan-products', entityId: id, user, before: existing, after: updated });
    return updated;
  }

  private validateRanges(p: { minAmountCents: number; maxAmountCents: number; minTenure: number; maxTenure: number }) {
    if (p.minAmountCents > p.maxAmountCents) throw new BadRequestException('Minimum amount exceeds maximum amount');
    if (p.minTenure > p.maxTenure) throw new BadRequestException('Minimum tenure exceeds maximum tenure');
  }

  private async validateGlCodes(mapping?: object) {
    const codes = Object.values(mapping ?? {}).filter((c): c is string => typeof c === 'string' && c.length > 0);
    if (codes.length) await this.accounts.postableByCodes(codes);
  }
}
