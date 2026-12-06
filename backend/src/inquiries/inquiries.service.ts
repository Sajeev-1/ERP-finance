import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { assertBranchAccess, branchFilter, hasPermission, resolveWriteBranch } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { addDaysUtc, businessToday, parseDateOnly } from '../common/utils/dates.js';
import { escapeRegex, normalizeMobile } from '../common/utils/text.js';
import { CustomersService } from '../customers/customers.service.js';
import { SequenceService } from '../database/sequence.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { AddFollowUpDto, ConvertInquiryDto, CreateInquiryDto, InquiryQueryDto, UpdateInquiryDto } from './dto/inquiry.dto.js';
import { INQUIRY_TRANSITIONS, type InquiryStatus } from './inquiry.constants.js';
import { Inquiry } from './schemas/inquiry.schema.js';

@Injectable()
export class InquiriesService {
  constructor(
    @InjectModel(Inquiry.name) private readonly model: Model<Inquiry>,
    private readonly sequences: SequenceService,
    private readonly branches: BranchesService,
    private readonly customers: CustomersService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async list(query: InquiryQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, ...branchFilter(user, query.branchId) };
    if (query.status) filter.status = query.status;
    if (query.source) filter.source = query.source;
    if (query.assignedTo) filter.assignedTo = new Types.ObjectId(query.assignedTo);
    if (query.mine) filter.assignedTo = new Types.ObjectId(user.id);
    if (query.followUp) {
      const today = businessToday();
      filter.status = { $in: ['NEW', 'CONTACTED', 'FOLLOW_UP'] };
      filter.nextFollowUpDate =
        query.followUp === 'today'
          ? today
          : query.followUp === 'overdue'
            ? { $lt: today }
            : { $gt: today, $lte: addDaysUtc(today, 7) };
    }
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [{ name: rx }, { inquiryNumber: rx }, { mobile: { $regex: `^${escapeRegex(normalizeMobile(query.search))}` } }, { nic: rx }];
    }
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .select('-followUps')
        .sort(buildSort(query.sort, ['createdAt', 'nextFollowUpDate', 'name', 'status'], { createdAt: -1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('assignedTo', 'fullName')
        .populate('productId', 'code name')
        .populate('branchId', 'code name')
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  /** Counts by status plus follow-ups due, for the pipeline header. */
  async stats(user: AuthUser, branchId?: string) {
    const scope = { ...NOT_DELETED, ...branchFilter(user, branchId) };
    const today = businessToday();
    const [byStatus, dueToday, overdue] = await Promise.all([
      this.model.aggregate<{ _id: string; count: number }>([{ $match: scope }, { $group: { _id: '$status', count: { $sum: 1 } } }]).exec(),
      this.model.countDocuments({ ...scope, status: { $in: ['NEW', 'CONTACTED', 'FOLLOW_UP'] }, nextFollowUpDate: today }).exec(),
      this.model.countDocuments({ ...scope, status: { $in: ['NEW', 'CONTACTED', 'FOLLOW_UP'] }, nextFollowUpDate: { $lt: today } }).exec(),
    ]);
    return { byStatus: Object.fromEntries(byStatus.map((s) => [s._id, s.count])), followUpsDueToday: dueToday, followUpsOverdue: overdue };
  }

  async findById(id: string, user: AuthUser) {
    const inquiry = await this.model
      .findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED })
      .populate('assignedTo', 'fullName email')
      .populate('productId', 'code name')
      .populate('branchId', 'code name')
      .populate('customerId', 'customerNumber fullName')
      .populate('createdBy', 'fullName')
      .lean()
      .exec();
    if (!inquiry) throw new NotFoundException('Inquiry not found');
    assertBranchAccess(user, (inquiry.branchId as unknown as { _id: Types.ObjectId })._id);
    return inquiry;
  }

  private async getRaw(id: string, user: AuthUser) {
    const inquiry = await this.model.findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED }).exec();
    if (!inquiry) throw new NotFoundException('Inquiry not found');
    assertBranchAccess(user, inquiry.branchId);
    return inquiry;
  }

  async create(dto: CreateInquiryDto, user: AuthUser) {
    const branchId = resolveWriteBranch(user, dto.branchId);
    const branchCode = await this.branches.getCode(branchId);
    const year = businessToday().getUTCFullYear();
    const inquiry = await this.model.create({
      ...dto,
      branchId,
      mobile: normalizeMobile(dto.mobile),
      inquiryNumber: await this.sequences.nextNumber('INQ', [branchCode, year], 5),
      productId: dto.productId ? new Types.ObjectId(dto.productId) : null,
      assignedTo: dto.assignedTo ? new Types.ObjectId(dto.assignedTo) : null,
      nextFollowUpDate: dto.nextFollowUpDate ? parseDateOnly(dto.nextFollowUpDate) : null,
      createdBy: new Types.ObjectId(user.id),
    });
    await this.audit.record({ action: 'inquiry.create', entity: 'inquiries', entityId: String(inquiry._id), user, branchId, after: inquiry.toObject() });
    if (dto.assignedTo && dto.assignedTo !== user.id) this.notifyAssignee(dto.assignedTo, inquiry.inquiryNumber, inquiry.name, String(inquiry._id));
    return this.findById(String(inquiry._id), user);
  }

  async update(id: string, dto: UpdateInquiryDto, user: AuthUser) {
    const inquiry = await this.getRaw(id, user);
    if (inquiry.status === 'CONVERTED') throw new BadRequestException('Converted inquiries cannot be edited');
    const before = inquiry.toObject();
    const { branchId, productId, assignedTo, nextFollowUpDate, mobile, ...rest } = dto;
    Object.assign(inquiry, rest);
    if (branchId) inquiry.branchId = resolveWriteBranch(user, branchId);
    if (mobile) inquiry.mobile = normalizeMobile(mobile);
    if (productId !== undefined) inquiry.productId = productId ? new Types.ObjectId(productId) : null;
    if (nextFollowUpDate !== undefined) inquiry.nextFollowUpDate = nextFollowUpDate ? parseDateOnly(nextFollowUpDate) : null;
    const reassigned = assignedTo !== undefined && String(inquiry.assignedTo ?? '') !== assignedTo;
    if (assignedTo !== undefined) inquiry.assignedTo = assignedTo ? new Types.ObjectId(assignedTo) : null;
    inquiry.updatedBy = new Types.ObjectId(user.id);
    await inquiry.save();
    await this.audit.record({ action: 'inquiry.update', entity: 'inquiries', entityId: id, user, branchId: inquiry.branchId, before, after: inquiry.toObject() });
    if (reassigned && assignedTo && assignedTo !== user.id) this.notifyAssignee(assignedTo, inquiry.inquiryNumber, inquiry.name, id);
    return this.findById(id, user);
  }

  async addFollowUp(id: string, dto: AddFollowUpDto, user: AuthUser) {
    const inquiry = await this.getRaw(id, user);
    if (['CONVERTED', 'CLOSED'].includes(inquiry.status)) throw new BadRequestException(`Inquiry is ${inquiry.status.toLowerCase()}`);
    if (dto.status) this.assertTransition(inquiry.status, dto.status);
    inquiry.followUps.push({
      note: dto.note,
      statusAfter: dto.status ?? null,
      nextFollowUpDate: dto.nextFollowUpDate ? parseDateOnly(dto.nextFollowUpDate) : null,
      by: new Types.ObjectId(user.id),
      byName: user.fullName,
    });
    if (dto.status) inquiry.status = dto.status;
    else if (inquiry.status === 'NEW') inquiry.status = 'CONTACTED';
    inquiry.nextFollowUpDate = dto.nextFollowUpDate ? parseDateOnly(dto.nextFollowUpDate) : null;
    inquiry.updatedBy = new Types.ObjectId(user.id);
    await inquiry.save();
    return this.findById(id, user);
  }

  async setStatus(id: string, status: InquiryStatus, reason: string | undefined, user: AuthUser) {
    const inquiry = await this.getRaw(id, user);
    this.assertTransition(inquiry.status, status);
    if (status === 'CLOSED' && !reason) throw new BadRequestException('A reason is required to close an inquiry');
    const before = inquiry.status;
    inquiry.status = status;
    if (status === 'CLOSED') {
      inquiry.closeReason = reason ?? '';
      inquiry.nextFollowUpDate = null;
    }
    inquiry.updatedBy = new Types.ObjectId(user.id);
    await inquiry.save();
    await this.audit.record({ action: `inquiry.status.${status.toLowerCase()}`, entity: 'inquiries', entityId: id, user, branchId: inquiry.branchId, before: { status: before }, after: { status, reason } });
    return this.findById(id, user);
  }

  /** Registers the customer from the inquiry and marks it converted. */
  async convert(id: string, dto: ConvertInquiryDto, user: AuthUser) {
    if (!hasPermission(user, 'customers.create')) throw new BadRequestException('Converting requires permission to register customers');
    const inquiry = await this.getRaw(id, user);
    if (inquiry.status === 'CONVERTED') throw new BadRequestException('Inquiry has already been converted');
    const customer = await this.customers.create({ ...dto, branchId: dto.branchId ?? String(inquiry.branchId) }, user, {
      sourceInquiryId: inquiry._id,
    });
    inquiry.status = 'CONVERTED';
    inquiry.customerId = customer._id as Types.ObjectId;
    inquiry.convertedAt = new Date();
    inquiry.nextFollowUpDate = null;
    inquiry.updatedBy = new Types.ObjectId(user.id);
    await inquiry.save();
    await this.audit.record({ action: 'inquiry.convert', entity: 'inquiries', entityId: id, user, branchId: inquiry.branchId, metadata: { customerId: String(customer._id) } });
    return { inquiry: await this.findById(id, user), customer };
  }

  private assertTransition(from: InquiryStatus, to: InquiryStatus): void {
    if (from === to) return;
    if (!INQUIRY_TRANSITIONS[from].includes(to)) {
      throw new BadRequestException(`Cannot move an inquiry from ${from} to ${to}`);
    }
  }

  private notifyAssignee(userId: string, number: string, name: string, id: string): void {
    this.notifications.safely(
      this.notifications.notifyUsers([userId], {
        type: 'inquiry.assigned',
        title: 'Inquiry assigned to you',
        message: `${number} — ${name}`,
        level: 'ACTION',
        link: `/inquiries/${id}`,
      }),
      'inquiry.assigned',
    );
  }
}
