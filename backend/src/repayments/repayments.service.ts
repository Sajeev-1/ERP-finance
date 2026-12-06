import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { AccountsService } from '../accounting/accounts.service.js';
import { JournalService } from '../accounting/journal.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { assertBranchAccess, branchFilter } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { businessToday, parseDateOnly, toDateOnlyString } from '../common/utils/dates.js';
import { formatLkr } from '../common/utils/money.js';
import { escapeRegex } from '../common/utils/text.js';
import { SequenceService } from '../database/sequence.service.js';
import { TransactionService } from '../database/transaction.service.js';
import { allocatePayment, totalOutstanding } from '../loans/engine/allocation.js';
import { resolveLoanGl } from '../loans/gl-mapping.js';
import { LoanEventsService } from '../loans/loan-events.service.js';
import { LoanStateService } from '../loans/loan-state.service.js';
import { LoanInstallment } from '../loans/schemas/loan-installment.schema.js';
import { Loan } from '../loans/schemas/loan.schema.js';
import { SettingsService } from '../settings/settings.service.js';
import type { CreateRepaymentDto, RepaymentQueryDto } from './dto/repayment.dto.js';
import { Repayment } from './schemas/repayment.schema.js';

@Injectable()
export class RepaymentsService {
  constructor(
    @InjectModel(Repayment.name) private readonly model: Model<Repayment>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(LoanInstallment.name) private readonly installments: Model<LoanInstallment>,
    private readonly accounts: AccountsService,
    private readonly journal: JournalService,
    private readonly loanState: LoanStateService,
    private readonly branches: BranchesService,
    private readonly sequences: SequenceService,
    private readonly settings: SettingsService,
    private readonly tx: TransactionService,
    private readonly events: LoanEventsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Records a receipt in ONE transaction: lock loan → bring penalties up to
   * date → allocate (oldest installment first, configured component order) →
   * update installments → journal (Dr Cash / Cr Loans Receivable / Cr Interest
   * / Cr Penalty) → refresh loan state (closes the loan when fully paid).
   */
  async create(dto: CreateRepaymentDto, user: AuthUser) {
    const today = businessToday();
    const paymentDate = dto.paymentDate ? parseDateOnly(dto.paymentDate) : today;
    if (paymentDate > today) throw new BadRequestException('The payment date cannot be in the future');
    const [glMapping, { repaymentAllocationOrder }] = await Promise.all([this.settings.section('glMapping'), this.settings.section('lending')]);

    const result = await this.tx.run(async (session) => {
      const loan = await this.loanState.lock(new Types.ObjectId(dto.loanId), session);
      if (!loan || loan.isDeleted) throw new NotFoundException('Loan not found');
      assertBranchAccess(user, loan.branchId);
      if (loan.status !== 'ACTIVE') throw new BadRequestException({ message: `Loan ${loan.loanNumber} is ${loan.status.toLowerCase()}`, code: 'LOAN_NOT_ACTIVE' });
      if (paymentDate < loan.disbursementDate) throw new BadRequestException('The payment date is before the disbursement date');
      await this.assertCashAccount(dto.cashAccountCode, session);

      // Default interest up to the value date (never re-charges days already accrued by the daily job).
      await this.loanState.accruePenalties(loan._id, session, paymentDate);
      const open = await this.installments.find({ loanId: loan._id, status: { $ne: 'PAID' } }).sort({ installmentNo: 1 }).session(session).lean().exec();
      const balances = open.map((i) => ({ ...i, id: String(i._id) }));
      const outstanding = totalOutstanding(balances);
      const { allocations, unallocatedCents } = allocatePayment(balances, dto.amountCents, repaymentAllocationOrder);
      if (unallocatedCents > 0) {
        throw new BadRequestException({
          message: `The amount exceeds the settlement balance of ${formatLkr(outstanding)}`,
          code: 'OVERPAYMENT',
          errors: { outstandingCents: outstanding },
        });
      }
      const totals = allocations.reduce(
        (t, a) => ({ principal: t.principal + a.principalCents, interest: t.interest + a.interestCents, penalty: t.penalty + a.penaltyCents }),
        { principal: 0, interest: 0, penalty: 0 },
      );
      await this.installments.bulkWrite(
        allocations.map((a) => ({
          updateOne: {
            filter: { _id: new Types.ObjectId(a.installmentId) },
            update: { $inc: { principalPaidCents: a.principalCents, interestPaidCents: a.interestCents, penaltyPaidCents: a.penaltyCents } },
          },
        })),
        { session },
      );

      const branchCode = await this.branches.getCode(loan.branchId);
      const receiptNumber = await this.sequences.nextNumber('RCP', [branchCode, paymentDate.getUTCFullYear()], 6, session);
      const repaymentId = new Types.ObjectId();
      const gl = resolveLoanGl(loan.product, glMapping);
      const entry = await this.journal.post(
        {
          date: paymentDate,
          branchId: loan.branchId,
          source: 'REPAYMENT',
          sourceRef: { type: 'REPAYMENT', id: repaymentId, number: receiptNumber },
          narration: `Receipt ${receiptNumber} — ${loan.loanNumber} ${loan.customerName}`,
          lines: [
            { accountCode: dto.cashAccountCode, debitCents: dto.amountCents, description: `${dto.paymentMethod}${dto.reference ? ` ${dto.reference}` : ''}` },
            { accountCode: gl.loanPrincipal, creditCents: totals.principal, description: 'Principal recovered' },
            { accountCode: gl.interestIncome, creditCents: totals.interest, description: 'Interest' },
            { accountCode: gl.penaltyIncome, creditCents: totals.penalty, description: 'Default interest' },
          ],
        },
        user,
        session,
      );
      await this.model.create(
        [
          {
            _id: repaymentId,
            receiptNumber,
            loanId: loan._id,
            loanNumber: loan.loanNumber,
            customerId: loan.customerId,
            branchId: loan.branchId,
            paymentDate,
            amountCents: dto.amountCents,
            principalCents: totals.principal,
            interestCents: totals.interest,
            penaltyCents: totals.penalty,
            paymentMethod: dto.paymentMethod,
            cashAccountCode: dto.cashAccountCode,
            reference: dto.reference ?? '',
            notes: dto.notes ?? '',
            allocations: allocations.map((a) => ({ ...a, installmentId: new Types.ObjectId(a.installmentId) })),
            journalEntryId: entry._id,
            createdBy: new Types.ObjectId(user.id),
          },
        ],
        { session },
      );
      await this.updateLastPayment(loan._id, session);
      await this.loanState.refresh(loan._id, session, today);
      await this.audit.record(
        {
          action: 'repayment.create',
          entity: 'repayments',
          entityId: String(repaymentId),
          user,
          branchId: loan.branchId,
          after: { receiptNumber, loanNumber: loan.loanNumber, amountCents: dto.amountCents, ...totals, paymentDate: toDateOnlyString(paymentDate), jvNumber: entry.jvNumber },
        },
        session,
      );
      return { repaymentId, loanId: loan._id };
    });

    await this.events.emit('repayment.posted', { loanId: result.loanId, repaymentId: result.repaymentId, amountCents: dto.amountCents, paymentDate });
    return this.findById(String(result.repaymentId), user);
  }

  /**
   * Reverses a receipt (bounced cheque, wrong loan, …): restores the
   * installment balances and posts a mirror journal entry dated today.
   * Nothing is deleted. Four-eyes: the cashier who issued it cannot reverse it.
   */
  async reverse(id: string, reason: string, user: AuthUser) {
    const today = businessToday();
    const result = await this.tx.run(async (session) => {
      const rep = await this.model.findById(id).session(session).lean().exec();
      if (!rep) throw new NotFoundException('Receipt not found');
      assertBranchAccess(user, rep.branchId);
      if (rep.status !== 'POSTED') throw new BadRequestException('This receipt has already been reversed');
      if (String(rep.createdBy) === user.id) {
        throw new ForbiddenException({ message: 'A receipt cannot be reversed by the user who issued it (four-eyes rule)', code: 'MAKER_CHECKER' });
      }
      const loan = await this.loanState.lock(rep.loanId, session);
      if (!loan) throw new NotFoundException('Loan not found');

      await this.installments.bulkWrite(
        rep.allocations.map((a) => ({
          updateOne: {
            filter: { _id: a.installmentId },
            update: { $inc: { principalPaidCents: -a.principalCents, interestPaidCents: -a.interestCents, penaltyPaidCents: -a.penaltyCents } },
          },
        })),
        { session },
      );
      const reversal = await this.journal.reverseEntry(
        rep.journalEntryId,
        {
          date: today,
          narration: `Reversal of receipt ${rep.receiptNumber} — ${reason}`,
          source: 'REPAYMENT_REVERSAL',
          sourceRef: { type: 'REPAYMENT', id: rep._id, number: rep.receiptNumber },
        },
        user,
        session,
      );
      const res = await this.model
        .updateOne(
          { _id: rep._id, status: 'POSTED' },
          { $set: { status: 'REVERSED', reversedAt: new Date(), reversedBy: new Types.ObjectId(user.id), reversalReason: reason, reversalJournalEntryId: reversal._id } },
          { session },
        )
        .exec();
      if (res.modifiedCount !== 1) throw new BadRequestException('This receipt has already been reversed');
      await this.updateLastPayment(rep.loanId, session);
      await this.loanState.refresh(rep.loanId, session, today);
      await this.audit.record(
        {
          action: 'repayment.reverse',
          entity: 'repayments',
          entityId: id,
          user,
          branchId: rep.branchId,
          before: { status: 'POSTED' },
          after: { status: 'REVERSED', reason, jvNumber: reversal.jvNumber },
        },
        session,
      );
      return rep;
    });
    await this.events.emit('repayment.reversed', { loanId: result.loanId, repaymentId: result._id, amountCents: result.amountCents, paymentDate: result.paymentDate });
    return this.findById(id, user);
  }

  async list(query: RepaymentQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { ...branchFilter(user, query.branchId) };
    if (query.loanId) filter.loanId = new Types.ObjectId(query.loanId);
    if (query.status) filter.status = query.status;
    if (query.from || query.to) {
      filter.paymentDate = { ...(query.from && { $gte: parseDateOnly(query.from) }), ...(query.to && { $lte: parseDateOnly(query.to) }) };
    }
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [{ receiptNumber: rx }, { loanNumber: rx }, { reference: rx }];
    }
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .select('-allocations')
        .sort(buildSort(query.sort, ['paymentDate', 'amountCents', 'createdAt', 'receiptNumber'], { paymentDate: -1, createdAt: -1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('customerId', 'fullName customerNumber')
        .populate('branchId', 'code')
        .populate('createdBy', 'fullName')
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  async findById(id: string, user: AuthUser) {
    const rep = await this.model
      .findById(id)
      .populate('customerId', 'fullName customerNumber mobile address')
      .populate('branchId', 'code name address phone')
      .populate('journalEntryId reversalJournalEntryId', 'jvNumber')
      .populate('createdBy reversedBy', 'fullName')
      .lean()
      .exec();
    if (!rep) throw new NotFoundException('Receipt not found');
    assertBranchAccess(user, (rep.branchId as unknown as { _id: Types.ObjectId })._id);
    const loan = await this.loans.findById(rep.loanId).select('loanNumber product.name totalOutstandingCents status').lean().exec();
    return { ...rep, loan };
  }

  private async updateLastPayment(loanId: Types.ObjectId, session: ClientSession) {
    const last = await this.model.findOne({ loanId, status: 'POSTED' }).sort({ paymentDate: -1, createdAt: -1 }).session(session).lean().exec();
    await this.loans
      .updateOne({ _id: loanId }, { $set: { lastPaymentDate: last?.paymentDate ?? null, lastPaymentAmountCents: last?.amountCents ?? 0 } }, { session })
      .exec();
  }

  private async assertCashAccount(code: string, session: ClientSession) {
    const account = (await this.accounts.postableByCodes([code], session)).get(code)!;
    if (!account.isCashOrBank) throw new BadRequestException(`GL account ${code} is not a cash or bank account`);
  }
}
