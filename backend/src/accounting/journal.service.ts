import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { assertBranchAccess, branchFilter, resolveWriteBranch } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { businessToday, parseDateOnly } from '../common/utils/dates.js';
import { escapeRegex } from '../common/utils/text.js';
import { SequenceService } from '../database/sequence.service.js';
import { TransactionService } from '../database/transaction.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import type { JournalSource } from './accounting.constants.js';
import { AccountsService, type GlAccountLean } from './accounts.service.js';
import type { JournalQueryDto, ManualJournalDto } from './dto/accounting.dto.js';
import { validateJournalLines } from './journal.validation.js';
import { PeriodsService } from './periods.service.js';
import { JournalEntry, type JournalLine } from './schemas/journal-entry.schema.js';

export interface PostingLine {
  accountCode: string;
  debitCents?: number;
  creditCents?: number;
  description?: string;
  /** Defaults to the entry's branch. */
  branchId?: Types.ObjectId;
}

export interface PostingInput {
  date: Date;
  branchId: Types.ObjectId;
  source: JournalSource;
  sourceRef?: { type: string; id: Types.ObjectId; number: string };
  narration: string;
  lines: PostingLine[];
}

type JournalLean = JournalEntry & { _id: Types.ObjectId };

@Injectable()
export class JournalService {
  constructor(
    @InjectModel(JournalEntry.name) private readonly model: Model<JournalEntry>,
    private readonly accounts: AccountsService,
    private readonly periods: PeriodsService,
    private readonly sequences: SequenceService,
    private readonly tx: TransactionService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ── Posting engine (used by every module that moves money) ────────────

  /**
   * Posts a balanced journal entry. This is the ONLY way balances change:
   * lines are validated (Dr = Cr), accounts must be postable, the period must
   * be open, and the entry is immutable once posted.
   */
  async post(input: PostingInput, user: AuthUser | null, session: ClientSession): Promise<JournalLean> {
    const lines = input.lines.filter((l) => (l.debitCents ?? 0) > 0 || (l.creditCents ?? 0) > 0);
    const accountMap = await this.accounts.postableByCodes(lines.map((l) => l.accountCode), session);
    const built = lines.map((l) => this.buildLine(accountMap.get(l.accountCode)!, l, input.branchId));
    const totals = validateJournalLines(built);
    const period = await this.periods.assertOpen(input.date, session);
    const jvNumber = await this.sequences.nextNumber('JV', [input.date.getUTCFullYear()], 6, session);
    const [entry] = await this.model.create(
      [
        {
          jvNumber,
          date: input.date,
          branchId: input.branchId,
          source: input.source,
          sourceRef: input.sourceRef ?? null,
          narration: input.narration,
          lines: built,
          ...totals,
          status: 'POSTED',
          fiscalPeriodId: period._id,
          createdBy: user ? new Types.ObjectId(user.id) : null,
          approvedBy: user ? new Types.ObjectId(user.id) : null,
          postedAt: new Date(),
        },
      ],
      { session },
    );
    return entry.toObject() as JournalLean;
  }

  /** Posts the mirror image of an entry and marks the original REVERSED. */
  async reverseEntry(
    entryId: Types.ObjectId,
    opts: { date: Date; narration: string; source: JournalSource; sourceRef?: PostingInput['sourceRef'] },
    user: AuthUser | null,
    session: ClientSession,
  ): Promise<JournalLean> {
    const original = await this.model.findById(entryId).session(session).lean().exec();
    if (!original) throw new NotFoundException('Journal entry not found');
    if (original.status !== 'POSTED') throw new BadRequestException(`Only posted entries can be reversed (status: ${original.status})`);
    const reversal = await this.post(
      {
        date: opts.date,
        branchId: original.branchId,
        source: opts.source,
        sourceRef: opts.sourceRef ?? { type: 'JOURNAL_ENTRY', id: original._id, number: original.jvNumber },
        narration: opts.narration,
        lines: original.lines.map((l) => ({
          accountCode: l.accountCode,
          debitCents: l.creditCents,
          creditCents: l.debitCents,
          description: `Reversal: ${l.description}`.trim(),
          branchId: l.branchId,
        })),
      },
      user,
      session,
    );
    await this.model
      .updateOne(
        { _id: original._id, status: 'POSTED' },
        { $set: { status: 'REVERSED', reversedById: reversal._id, reversedAt: new Date() } },
        { session },
      )
      .exec();
    await this.model.updateOne({ _id: reversal._id }, { $set: { reversalOfId: original._id } }, { session }).exec();
    return { ...reversal, reversalOfId: original._id };
  }

  private buildLine(account: GlAccountLean, line: PostingLine, defaultBranch: Types.ObjectId): JournalLine {
    return {
      accountId: account._id,
      accountCode: account.code,
      accountName: account.name,
      accountType: account.type,
      debitCents: line.debitCents ?? 0,
      creditCents: line.creditCents ?? 0,
      branchId: line.branchId ?? defaultBranch,
      description: line.description ?? '',
    };
  }

  // ── Queries ────────────────────────────────────────────────────────────

  async list(query: JournalQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { isDeleted: { $ne: true }, ...branchFilter(user, query.branchId) };
    if (query.status) filter.status = query.status;
    if (query.source) filter.source = query.source;
    if (query.accountId) filter['lines.accountId'] = new Types.ObjectId(query.accountId);
    if (query.from || query.to) {
      const range: Record<string, Date> = {};
      if (query.from) range.$gte = parseDateOnly(query.from);
      if (query.to) range.$lte = parseDateOnly(query.to);
      filter.date = range;
    }
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [{ jvNumber: rx }, { narration: rx }, { 'sourceRef.number': rx }];
    }
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .sort(buildSort(query.sort, ['date', 'jvNumber', 'createdAt', 'totalDebitCents'], { date: -1, createdAt: -1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('branchId', 'code name')
        .populate('createdBy', 'fullName')
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  async findById(id: string, user: AuthUser) {
    const entry = await this.model
      .findOne({ _id: new Types.ObjectId(id), isDeleted: { $ne: true } })
      .populate('branchId', 'code name')
      .populate('createdBy', 'fullName')
      .populate('submittedBy', 'fullName')
      .populate('approvedBy', 'fullName')
      .populate('fiscalPeriodId', 'name status')
      .lean()
      .exec();
    if (!entry) throw new NotFoundException('Journal entry not found');
    assertBranchAccess(user, (entry.branchId as unknown as { _id: Types.ObjectId })._id);
    return entry;
  }

  /** Journal entries created for a business document (e.g. a loan or receipt). */
  bySource(type: string, id: Types.ObjectId) {
    return this.model.find({ 'sourceRef.type': type, 'sourceRef.id': id }).sort({ createdAt: 1 }).lean().exec();
  }

  // ── Manual journal vouchers (maker-checker) ────────────────────────────

  private async buildManualLines(dto: ManualJournalDto, branchId: Types.ObjectId, user: AuthUser) {
    const accountMap = await this.accounts.postableByIds(dto.lines.map((l) => l.accountId));
    const lines = dto.lines.map((l) => {
      const lineBranch = l.branchId ? resolveWriteBranch(user, l.branchId) : branchId;
      return this.buildLine(accountMap.get(l.accountId)!, { accountCode: '', debitCents: l.debitCents, creditCents: l.creditCents, description: l.description, branchId: lineBranch }, branchId);
    });
    return { lines, totals: validateJournalLines(lines) };
  }

  async createDraft(dto: ManualJournalDto, user: AuthUser) {
    const branchId = resolveWriteBranch(user, dto.branchId);
    const date = parseDateOnly(dto.date);
    const { lines, totals } = await this.buildManualLines(dto, branchId, user);
    const entry = await this.model.create({
      jvNumber: `DRAFT-${new Types.ObjectId().toHexString()}`,
      date,
      branchId,
      source: 'MANUAL',
      narration: dto.narration,
      lines,
      ...totals,
      status: 'DRAFT',
      createdBy: new Types.ObjectId(user.id),
    });
    await this.audit.record({ action: 'journal.create', entity: 'journal-entries', entityId: String(entry._id), user, branchId, after: entry.toObject() });
    return this.findById(String(entry._id), user);
  }

  async updateDraft(id: string, dto: ManualJournalDto, user: AuthUser) {
    const entry = await this.getManual(id, user);
    if (!['DRAFT', 'REJECTED'].includes(entry.status)) throw new BadRequestException('Only draft or rejected vouchers can be edited');
    if (String(entry.createdBy) !== user.id) throw new ForbiddenException('Only the preparer can edit this voucher');
    const branchId = resolveWriteBranch(user, dto.branchId ?? String(entry.branchId));
    const { lines, totals } = await this.buildManualLines(dto, branchId, user);
    await this.model
      .updateOne({ _id: entry._id }, { $set: { date: parseDateOnly(dto.date), branchId, narration: dto.narration, lines, ...totals, status: 'DRAFT', rejectionReason: '' } })
      .exec();
    await this.audit.record({ action: 'journal.update', entity: 'journal-entries', entityId: id, user, branchId, before: entry });
    return this.findById(id, user);
  }

  async submit(id: string, user: AuthUser) {
    const entry = await this.getManual(id, user);
    if (!['DRAFT', 'REJECTED'].includes(entry.status)) throw new BadRequestException('Only draft vouchers can be submitted');
    await this.periods.assertOpen(entry.date);
    await this.model.updateOne({ _id: entry._id }, { $set: { status: 'PENDING_APPROVAL', submittedBy: new Types.ObjectId(user.id) } }).exec();
    await this.audit.record({ action: 'journal.submit', entity: 'journal-entries', entityId: id, user, branchId: entry.branchId });
    this.notifications.safely(
      this.notifications.notifyByPermission(
        'journals.approve',
        entry.branchId,
        { type: 'journal.submitted', title: 'Journal voucher awaiting approval', message: entry.narration, level: 'ACTION', link: `/accounting/journals/${id}` },
        { excludeUserIds: [user.id] },
      ),
      'journal.submitted',
    );
    return this.findById(id, user);
  }

  async approve(id: string, user: AuthUser) {
    const entry = await this.getManual(id, user);
    if (entry.status !== 'PENDING_APPROVAL') throw new BadRequestException('Voucher is not awaiting approval');
    if (String(entry.createdBy) === user.id || String(entry.submittedBy) === user.id) {
      throw new ForbiddenException({ message: 'You cannot approve a voucher you prepared (maker-checker)', code: 'MAKER_CHECKER' });
    }
    await this.tx.run(async (session) => {
      const period = await this.periods.assertOpen(entry.date, session);
      const jvNumber = await this.sequences.nextNumber('JV', [entry.date.getUTCFullYear()], 6, session);
      const res = await this.model
        .updateOne(
          { _id: entry._id, status: 'PENDING_APPROVAL' },
          { $set: { status: 'POSTED', jvNumber, fiscalPeriodId: period._id, approvedBy: new Types.ObjectId(user.id), postedAt: new Date() } },
          { session },
        )
        .exec();
      if (res.modifiedCount !== 1) throw new BadRequestException('Voucher was modified concurrently; reload and retry');
      await this.audit.record({ action: 'journal.approve', entity: 'journal-entries', entityId: id, user, branchId: entry.branchId, metadata: { jvNumber } }, session);
    });
    this.notifications.safely(
      this.notifications.notifyUsers([entry.createdBy], { type: 'journal.posted', title: 'Journal voucher posted', message: entry.narration, level: 'SUCCESS', link: `/accounting/journals/${id}` }),
      'journal.posted',
    );
    return this.findById(id, user);
  }

  async reject(id: string, reason: string, user: AuthUser) {
    const entry = await this.getManual(id, user);
    if (entry.status !== 'PENDING_APPROVAL') throw new BadRequestException('Voucher is not awaiting approval');
    await this.model.updateOne({ _id: entry._id }, { $set: { status: 'REJECTED', rejectionReason: reason } }).exec();
    await this.audit.record({ action: 'journal.reject', entity: 'journal-entries', entityId: id, user, branchId: entry.branchId, metadata: { reason } });
    this.notifications.safely(
      this.notifications.notifyUsers([entry.createdBy], { type: 'journal.rejected', title: 'Journal voucher rejected', message: reason, level: 'WARNING', link: `/accounting/journals/${id}` }),
      'journal.rejected',
    );
    return this.findById(id, user);
  }

  async discardDraft(id: string, user: AuthUser) {
    const entry = await this.getManual(id, user);
    if (!['DRAFT', 'REJECTED'].includes(entry.status)) throw new BadRequestException('Only draft or rejected vouchers can be discarded');
    await this.model.updateOne({ _id: entry._id }, { $set: { isDeleted: true } }).exec();
    await this.audit.record({ action: 'journal.discard', entity: 'journal-entries', entityId: id, user, branchId: entry.branchId, before: entry });
    return { deleted: true };
  }

  /** Reverses a posted MANUAL voucher. System postings are reversed by their owning module. */
  async reverseManual(id: string, reason: string, dateStr: string | undefined, user: AuthUser) {
    const entry = await this.getManual(id, user);
    if (entry.status !== 'POSTED') throw new BadRequestException('Only posted vouchers can be reversed');
    const date = dateStr ? parseDateOnly(dateStr) : businessToday();
    if (date < entry.date) throw new BadRequestException('The reversal date cannot be earlier than the original entry date');
    const reversal = await this.tx.run(async (session) => {
      const rev = await this.reverseEntry(entry._id, { date, narration: `Reversal of ${entry.jvNumber}: ${reason}`, source: 'REVERSAL' }, user, session);
      await this.audit.record({ action: 'journal.reverse', entity: 'journal-entries', entityId: id, user, branchId: entry.branchId, metadata: { reason, reversal: rev.jvNumber } }, session);
      return rev;
    });
    return this.findById(String(reversal._id), user);
  }

  private async getManual(id: string, user: AuthUser): Promise<JournalLean> {
    const entry = await this.model.findOne({ _id: new Types.ObjectId(id), isDeleted: { $ne: true } }).lean().exec();
    if (!entry) throw new NotFoundException('Journal entry not found');
    assertBranchAccess(user, entry.branchId);
    if (entry.source !== 'MANUAL') throw new BadRequestException('System-generated entries are managed by their source module');
    return entry as JournalLean;
  }
}

