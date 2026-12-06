import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { assertBranchAccess, branchFilter, hasPermission, resolveWriteBranch } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor, type PaginationQueryDto } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { provinceOfDistrict } from '../common/sri-lanka.js';
import { parseDateOnly, toDateOnlyString } from '../common/utils/dates.js';
import { maskNic, normalizeNic, parseNic } from '../common/utils/nic.js';
import { escapeRegex, normalizeMobile } from '../common/utils/text.js';
import { SequenceService } from '../database/sequence.service.js';
import { DocumentsService } from '../documents/documents.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type {
  CreateCustomerDto,
  CreateInteractionDto,
  CustomerQueryDto,
  DuplicateCheckQueryDto,
  UpdateCustomerDto,
  VerifyKycDto,
} from './dto/customer.dto.js';
import { CustomerInteraction } from './schemas/customer-interaction.schema.js';
import { Customer } from './schemas/customer.schema.js';
import { KycReview } from './schemas/kyc-review.schema.js';

type CustomerLean = Customer & { _id: Types.ObjectId };

const IDENTITY_FIELDS = ['fullName', 'nic', 'dateOfBirth', 'businessRegNo'] as const;

@Injectable()
export class CustomersService {
  constructor(
    @InjectModel(Customer.name) private readonly model: Model<Customer>,
    @InjectModel(KycReview.name) private readonly kycReviews: Model<KycReview>,
    @InjectModel(CustomerInteraction.name) private readonly interactions: Model<CustomerInteraction>,
    private readonly sequences: SequenceService,
    private readonly documents: DocumentsService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ── Presentation ───────────────────────────────────────────────────────

  /** Masks the NIC unless the user may view sensitive data. */
  present<T extends { nic?: string | null }>(customer: T, user: AuthUser): T & { nicMasked: boolean } {
    const masked = !hasPermission(user, 'customers.viewSensitive');
    return { ...customer, nic: masked ? maskNic(customer.nic) : (customer.nic ?? null), nicMasked: masked };
  }

  // ── Queries ────────────────────────────────────────────────────────────

  async list(query: CustomerQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, ...branchFilter(user, query.branchId) };
    if (query.type) filter.type = query.type;
    if (query.kycStatus) filter['kyc.status'] = query.kycStatus;
    if (query.status) filter.status = query.status;
    if (query.relationshipOfficerId) filter.relationshipOfficerId = new Types.ObjectId(query.relationshipOfficerId);
    if (query.search) filter.$or = this.searchClauses(query.search);

    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .select('customerNumber type fullName nameWithInitials nic businessRegNo mobile address.city address.district kyc.status kyc.riskRating status branchId createdAt')
        .sort(buildSort(query.sort, ['createdAt', 'fullName', 'customerNumber'], { createdAt: -1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('branchId', 'code name')
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items.map((c) => this.present(c, user)), total, query.page, query.limit);
  }

  private searchClauses(search: string): Record<string, unknown>[] {
    const term = search.trim();
    const prefix = { $regex: `^${escapeRegex(term.toUpperCase())}` };
    const contains = { $regex: escapeRegex(term), $options: 'i' };
    const clauses: Record<string, unknown>[] = [
      { fullName: contains },
      { nameWithInitials: contains },
      { customerNumber: prefix },
      { nic: prefix },
      { businessRegNo: prefix },
    ];
    if (/^[+\d][\d\s-]{3,}$/.test(term)) clauses.push({ mobile: { $regex: `^${escapeRegex(normalizeMobile(term))}` } });
    return clauses;
  }

  async findById(id: string, user: AuthUser) {
    const customer = await this.getScoped(id, user);
    const populated = await this.model
      .findById(customer._id)
      .populate('branchId', 'code name')
      .populate('relationshipOfficerId', 'fullName email')
      .populate('kyc.submittedBy', 'fullName')
      .populate('kyc.reviewedBy', 'fullName')
      .populate('createdBy', 'fullName')
      .lean()
      .exec();
    return this.present(populated as CustomerLean, user);
  }

  /** Loads a customer the user is allowed to see (404 when missing, 403 when other branch). */
  async getScoped(id: string, user: AuthUser, session?: ClientSession): Promise<CustomerLean> {
    const customer = await this.model
      .findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED })
      .session(session ?? null)
      .lean()
      .exec();
    if (!customer) throw new NotFoundException('Customer not found');
    assertBranchAccess(user, customer.branchId);
    return customer as CustomerLean;
  }

  async findDuplicates(query: DuplicateCheckQueryDto, user: AuthUser) {
    const or: Record<string, unknown>[] = [];
    if (query.nic) or.push({ nic: normalizeNic(query.nic) });
    if (query.mobile) or.push({ mobile: normalizeMobile(query.mobile) });
    if (query.businessRegNo) or.push({ businessRegNo: query.businessRegNo });
    if (!or.length) return [];
    // Duplicates are checked company-wide (a customer must not be registered twice in different branches).
    const matches = await this.model
      .find({ ...NOT_DELETED, $or: or })
      .select('customerNumber fullName nic mobile businessRegNo branchId status kyc.status')
      .populate('branchId', 'code name')
      .limit(10)
      .lean()
      .exec();
    return matches.map((m) => this.present(m, user));
  }

  // ── Commands ───────────────────────────────────────────────────────────

  async create(dto: CreateCustomerDto, user: AuthUser, extra: { sourceInquiryId?: Types.ObjectId; session?: ClientSession } = {}) {
    const branchId = resolveWriteBranch(user, dto.branchId);
    const data = this.normalize(dto);
    await this.assertUnique(data);

    const [created] = await this.model.create(
      [
        {
          ...data,
          type: dto.type,
          branchId,
          customerNumber: await this.sequences.nextNumber('CUS', [], 6, extra.session),
          kyc: { status: 'PENDING' },
          relationshipOfficerId: dto.relationshipOfficerId ? new Types.ObjectId(dto.relationshipOfficerId) : new Types.ObjectId(user.id),
          sourceInquiryId: extra.sourceInquiryId ?? null,
          createdBy: new Types.ObjectId(user.id),
        },
      ],
      { session: extra.session },
    );
    await this.audit.record(
      { action: 'customer.create', entity: 'customers', entityId: String(created._id), user, branchId, after: created.toObject() },
      extra.session,
    );
    return this.present(created.toObject() as CustomerLean, user);
  }

  async update(id: string, dto: UpdateCustomerDto, user: AuthUser) {
    const existing = await this.getScoped(id, user);
    const data = this.normalize({ ...dto, type: existing.type } as CreateCustomerDto, true);
    await this.assertUnique(data, existing._id);

    const identityChanged = IDENTITY_FIELDS.some((f) => {
      if (!(f in data)) return false;
      const before = existing[f] instanceof Date ? toDateOnlyString(existing[f] as Date) : existing[f];
      const after = data[f] instanceof Date ? toDateOnlyString(data[f] as Date) : data[f];
      return before !== after;
    });
    const update: Record<string, unknown> = { ...data, updatedBy: new Types.ObjectId(user.id) };
    if (dto.relationshipOfficerId) update.relationshipOfficerId = new Types.ObjectId(dto.relationshipOfficerId);
    if (identityChanged && existing.kyc.status !== 'PENDING') {
      // Identity data changed after KYC: the customer must be re-verified.
      update['kyc.status'] = 'PENDING';
      update['kyc.reviewedAt'] = null;
      update['kyc.reviewedBy'] = null;
      await this.recordKyc(existing, 'RESET', user, 'Identity details changed — KYC reset to pending');
    }
    const after = await this.model.findByIdAndUpdate(existing._id, { $set: update }, { returnDocument: 'after' }).lean().exec();
    await this.audit.record({ action: 'customer.update', entity: 'customers', entityId: id, user, branchId: existing.branchId, before: existing, after });
    return this.present(after as CustomerLean, user);
  }

  async setStatus(id: string, status: 'ACTIVE' | 'INACTIVE' | 'BLACKLISTED', reason: string | undefined, user: AuthUser) {
    const existing = await this.getScoped(id, user);
    if ((status === 'BLACKLISTED' || existing.status === 'BLACKLISTED') && !hasPermission(user, 'kyc.verify')) {
      throw new ForbiddenException('Blacklisting decisions require the KYC verification permission');
    }
    if (status === 'BLACKLISTED' && !reason) throw new BadRequestException('A reason is required to blacklist a customer');
    const after = await this.model
      .findByIdAndUpdate(existing._id, { $set: { status, statusReason: reason ?? '', updatedBy: new Types.ObjectId(user.id) } }, { returnDocument: 'after' })
      .lean()
      .exec();
    await this.audit.record({
      action: `customer.status.${status.toLowerCase()}`,
      entity: 'customers',
      entityId: id,
      user,
      branchId: existing.branchId,
      before: { status: existing.status },
      after: { status, reason },
    });
    return this.present(after as CustomerLean, user);
  }

  // ── KYC ────────────────────────────────────────────────────────────────

  async kycRequirements(id: string, user: AuthUser) {
    const customer = await this.getScoped(id, user);
    const required = (await this.settings.section('kyc')).requiredDocuments[customer.type] ?? [];
    const present = await this.documents.categoriesFor('CUSTOMER', customer._id);
    return { required, present, missing: required.filter((c) => !present.includes(c)) };
  }

  async submitKyc(id: string, remarks: string | undefined, user: AuthUser) {
    const customer = await this.getScoped(id, user);
    if (!['PENDING', 'REJECTED'].includes(customer.kyc.status)) {
      throw new BadRequestException(`KYC is already ${customer.kyc.status.toLowerCase()}`);
    }
    const { missing } = await this.kycRequirements(id, user);
    if (missing.length) {
      throw new BadRequestException({ message: 'Required KYC documents are missing', code: 'KYC_DOCUMENTS_MISSING', errors: missing });
    }
    await this.model
      .updateOne(
        { _id: customer._id },
        { $set: { 'kyc.status': 'SUBMITTED', 'kyc.submittedAt': new Date(), 'kyc.submittedBy': new Types.ObjectId(user.id), 'kyc.remarks': remarks ?? '' } },
      )
      .exec();
    await this.recordKyc(customer, 'SUBMIT', user, remarks ?? '');
    this.notifications.safely(
      this.notifications.notifyByPermission(
        'kyc.verify',
        customer.branchId,
        {
          type: 'kyc.submitted',
          title: 'KYC awaiting verification',
          message: `${customer.fullName} (${customer.customerNumber}) was submitted for KYC verification.`,
          level: 'ACTION',
          link: `/customers/${id}`,
        },
        { excludeUserIds: [user.id] },
      ),
      'kyc.submitted',
    );
    return this.findById(id, user);
  }

  async verifyKyc(id: string, dto: VerifyKycDto, user: AuthUser) {
    const customer = await this.assertReviewable(id, user);
    await this.model
      .updateOne(
        { _id: customer._id },
        {
          $set: {
            'kyc.status': 'VERIFIED',
            'kyc.riskRating': dto.riskRating,
            'kyc.isPep': dto.isPep ?? false,
            'kyc.reviewedAt': new Date(),
            'kyc.reviewedBy': new Types.ObjectId(user.id),
            'kyc.remarks': dto.remarks ?? '',
          },
        },
      )
      .exec();
    await this.recordKyc(customer, 'VERIFY', user, dto.remarks ?? '', dto.riskRating, dto.isPep ?? false);
    this.notifications.safely(
      this.notifications.notifyUsers([customer.kyc.submittedBy, customer.createdBy], {
        type: 'kyc.verified',
        title: 'KYC verified',
        message: `${customer.fullName} (${customer.customerNumber}) is now KYC verified (${dto.riskRating} risk).`,
        level: 'SUCCESS',
        link: `/customers/${id}`,
      }),
      'kyc.verified',
    );
    return this.findById(id, user);
  }

  async rejectKyc(id: string, remarks: string, user: AuthUser) {
    const customer = await this.assertReviewable(id, user);
    await this.model
      .updateOne(
        { _id: customer._id },
        { $set: { 'kyc.status': 'REJECTED', 'kyc.reviewedAt': new Date(), 'kyc.reviewedBy': new Types.ObjectId(user.id), 'kyc.remarks': remarks } },
      )
      .exec();
    await this.recordKyc(customer, 'REJECT', user, remarks);
    this.notifications.safely(
      this.notifications.notifyUsers([customer.kyc.submittedBy, customer.createdBy], {
        type: 'kyc.rejected',
        title: 'KYC rejected',
        message: `${customer.fullName} (${customer.customerNumber}): ${remarks}`,
        level: 'WARNING',
        link: `/customers/${id}`,
      }),
      'kyc.rejected',
    );
    return this.findById(id, user);
  }

  async kycHistory(id: string, user: AuthUser) {
    const customer = await this.getScoped(id, user);
    return this.kycReviews.find({ customerId: customer._id }).sort({ createdAt: -1 }).lean().exec();
  }

  /** Maker-checker: the person who registered or submitted a customer cannot verify them. */
  private async assertReviewable(id: string, user: AuthUser) {
    const customer = await this.getScoped(id, user);
    if (customer.kyc.status !== 'SUBMITTED') throw new BadRequestException('KYC has not been submitted for review');
    if (String(customer.kyc.submittedBy) === user.id || String(customer.createdBy) === user.id) {
      throw new ForbiddenException({ message: 'You cannot review KYC that you registered or submitted (maker-checker)', code: 'MAKER_CHECKER' });
    }
    return customer;
  }

  private async recordKyc(customer: CustomerLean, action: string, user: AuthUser, remarks: string, riskRating?: string, isPep?: boolean) {
    await this.kycReviews.create({
      customerId: customer._id,
      branchId: customer.branchId,
      action,
      remarks,
      riskRating: riskRating ?? null,
      isPep: isPep ?? null,
      userId: new Types.ObjectId(user.id),
      userName: user.fullName,
    });
    await this.audit.record({ action: `customer.kyc.${action.toLowerCase()}`, entity: 'customers', entityId: String(customer._id), user, branchId: customer.branchId, metadata: { remarks, riskRating } });
  }

  // ── CRM interactions ───────────────────────────────────────────────────

  async listInteractions(id: string, query: PaginationQueryDto, user: AuthUser) {
    const customer = await this.getScoped(id, user);
    const filter = { customerId: customer._id };
    const [items, total] = await Promise.all([
      this.interactions.find(filter).sort({ occurredAt: -1 }).skip(skipFor(query)).limit(query.limit).populate('createdBy', 'fullName').lean().exec(),
      this.interactions.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  async addInteraction(id: string, dto: CreateInteractionDto, user: AuthUser) {
    const customer = await this.getScoped(id, user);
    const occurredAt = dto.occurredAt ? new Date(dto.occurredAt) : new Date();
    if (Number.isNaN(occurredAt.getTime())) throw new BadRequestException('occurredAt is not a valid date-time');
    const created = await this.interactions.create({
      customerId: customer._id,
      branchId: customer.branchId,
      type: dto.type,
      subject: dto.subject,
      notes: dto.notes ?? '',
      occurredAt,
      followUpDate: dto.followUpDate ? parseDateOnly(dto.followUpDate) : null,
      createdBy: new Types.ObjectId(user.id),
    });
    return created.toObject();
  }

  // ── Lending integration ────────────────────────────────────────────────

  /** Customer eligible to borrow: active and (optionally) KYC verified. */
  async assertEligible(id: string | Types.ObjectId, user: AuthUser, requireVerifiedKyc: boolean, session?: ClientSession) {
    const customer = await this.getScoped(String(id), user, session);
    if (customer.status !== 'ACTIVE') throw new BadRequestException(`Customer ${customer.customerNumber} is ${customer.status.toLowerCase()}`);
    if (requireVerifiedKyc && customer.kyc.status !== 'VERIFIED') {
      throw new BadRequestException({ message: `Customer ${customer.customerNumber} is not KYC verified`, code: 'KYC_NOT_VERIFIED' });
    }
    return customer;
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private normalize(dto: Partial<CreateCustomerDto>, partial = false): Record<string, unknown> & Partial<Customer> {
    const out: Record<string, unknown> = {};
    const copy = [
      'fullName', 'nameWithInitials', 'title', 'maritalStatus', 'nationality', 'occupation', 'employer',
      'monthlyIncomeCents', 'natureOfBusiness', 'contactPerson', 'phone', 'email', 'address', 'preferredLanguage',
    ] as const;
    for (const key of copy) if (dto[key] !== undefined) out[key] = dto[key];
    if (dto.mobile !== undefined) out.mobile = normalizeMobile(dto.mobile);
    if (dto.address) {
      if (provinceOfDistrict(dto.address.district) !== dto.address.province) {
        throw new BadRequestException(`${dto.address.district} district is not in ${dto.address.province} province`);
      }
    }

    if (dto.type === 'INDIVIDUAL') {
      if (!partial && !dto.nic) throw new BadRequestException('NIC is required for individual customers');
      if (dto.nic) {
        const info = parseNic(dto.nic);
        if (!info) throw new BadRequestException('Invalid NIC number');
        out.nic = info.normalized;
        if (dto.dateOfBirth) {
          const dob = parseDateOnly(dto.dateOfBirth);
          if (info.dateOfBirth && toDateOnlyString(info.dateOfBirth) !== dto.dateOfBirth) {
            throw new BadRequestException(`Date of birth does not match the NIC (${toDateOnlyString(info.dateOfBirth)})`);
          }
          out.dateOfBirth = dob;
        } else {
          out.dateOfBirth = info.dateOfBirth;
        }
        if (dto.gender && dto.gender !== info.gender) throw new BadRequestException(`Gender does not match the NIC (${info.gender})`);
        out.gender = info.gender;
      } else if (dto.dateOfBirth) {
        out.dateOfBirth = parseDateOnly(dto.dateOfBirth);
      }
    } else if (dto.type === 'CORPORATE') {
      if (!partial && !dto.businessRegNo) throw new BadRequestException('Business registration number is required for corporate customers');
      if (dto.businessRegNo) out.businessRegNo = dto.businessRegNo;
      if (dto.dateOfIncorporation) out.dateOfIncorporation = parseDateOnly(dto.dateOfIncorporation);
    }
    return out as Record<string, unknown> & Partial<Customer>;
  }

  private async assertUnique(data: Partial<Customer>, excludeId?: Types.ObjectId): Promise<void> {
    const checks: Array<[string, unknown]> = [];
    if (data.nic) checks.push(['nic', data.nic]);
    if (data.businessRegNo) checks.push(['businessRegNo', data.businessRegNo]);
    for (const [field, value] of checks) {
      const filter: Record<string, unknown> = { [field]: value, ...NOT_DELETED };
      if (excludeId) filter._id = { $ne: excludeId };
      const dup = await this.model.findOne(filter).select('customerNumber branchId').populate('branchId', 'code').lean().exec();
      if (dup) {
        throw new ConflictException({
          message: `A customer with this ${field === 'nic' ? 'NIC' : 'business registration number'} already exists (${dup.customerNumber})`,
          code: 'DUPLICATE_CUSTOMER',
          errors: [{ customerId: String(dup._id), customerNumber: dup.customerNumber }],
        });
      }
    }
  }
}
