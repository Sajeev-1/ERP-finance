import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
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
import { CustomersService } from '../customers/customers.service.js';
import { SequenceService } from '../database/sequence.service.js';
import { TransactionService } from '../database/transaction.service.js';
import { buildSchedule, computeFees } from '../loans/engine/schedule.calculator.js';
import { resolveLoanGl } from '../loans/gl-mapping.js';
import { LoanApplicationsService } from '../loans/loan-applications.service.js';
import { LoanStateService } from '../loans/loan-state.service.js';
import { LoanInstallment } from '../loans/schemas/loan-installment.schema.js';
import { Loan } from '../loans/schemas/loan.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type { DisburseDto, DisbursementQueryDto } from './dto/disbursement.dto.js';
import { Disbursement } from './schemas/disbursement.schema.js';

@Injectable()
export class DisbursementsService {
  constructor(
    @InjectModel(Disbursement.name) private readonly model: Model<Disbursement>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(LoanInstallment.name) private readonly installments: Model<LoanInstallment>,
    private readonly applications: LoanApplicationsService,
    private readonly customers: CustomersService,
    private readonly accounts: AccountsService,
    private readonly journal: JournalService,
    private readonly loanState: LoanStateService,
    private readonly branches: BranchesService,
    private readonly sequences: SequenceService,
    private readonly settings: SettingsService,
    private readonly tx: TransactionService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /**
   * Converts an APPROVED application into a live loan in ONE transaction:
   * loan + installment schedule + disbursement voucher + journal entry
   * (Dr Loans Receivable / Cr Cash-Bank net / Cr fee income) + application → DISBURSED.
   */
  async disburse(applicationId: string, dto: DisburseDto, user: AuthUser) {
    const today = businessToday();
    const date = dto.date ? parseDateOnly(dto.date) : today;
    if (date > today) throw new BadRequestException('The disbursement date cannot be in the future');
    const firstDueDate = dto.firstDueDate ? parseDateOnly(dto.firstDueDate) : undefined;
    const [glMapping, { requireVerifiedKycForSubmission }] = await Promise.all([this.settings.section('glMapping'), this.settings.section('lending')]);

    const result = await this.tx.run(async (session) => {
      const app = await this.applications.getScoped(applicationId, user, session);
      if (app.status !== 'APPROVED') throw new BadRequestException({ message: `Only approved applications can be disbursed (current: ${app.status})`, code: 'INVALID_STATUS' });
      await this.customers.assertEligible(app.customerId, user, requireVerifiedKycForSubmission, session);
      await this.assertCashAccount(dto.cashAccountCode, session);

      const principal = app.approvedAmountCents ?? app.requestedAmountCents;
      const tenure = app.approvedTenure ?? app.tenure;
      let schedule;
      try {
        schedule = buildSchedule({
          principalCents: principal,
          annualRatePercent: app.product.annualInterestRate,
          tenure,
          frequency: app.product.repaymentFrequency,
          method: app.product.interestMethod,
          disbursementDate: date,
          firstDueDate,
        });
      } catch (err) {
        throw new BadRequestException((err as Error).message);
      }
      const fees = computeFees(principal, app.product.processingFee, app.product.documentationFee);
      if (fees.netDisbursementCents <= 0) throw new BadRequestException('Fees exceed the loan amount');

      const branchCode = await this.branches.getCode(app.branchId);
      const year = date.getUTCFullYear();
      const loanNumber = await this.sequences.nextNumber('LN', [branchCode, year], 5, session);
      const disbursementNumber = await this.sequences.nextNumber('DSB', [branchCode, year], 6, session);
      const loanId = new Types.ObjectId();
      const userId = new Types.ObjectId(user.id);

      await this.loans.create(
        [
          {
            _id: loanId,
            loanNumber,
            applicationId: app._id,
            customerId: app.customerId,
            customerName: app.customerName,
            customerNumber: app.customerNumber,
            branchId: app.branchId,
            productId: app.productId,
            product: app.product,
            loanOfficerId: app.loanOfficerId,
            principalCents: principal,
            tenure,
            installmentCents: schedule.installmentCents,
            totalInterestCents: schedule.totalInterestCents,
            totalPayableCents: schedule.totalPayableCents,
            processingFeeCents: fees.processingFeeCents,
            documentationFeeCents: fees.documentationFeeCents,
            netDisbursedCents: fees.netDisbursementCents,
            disbursementDate: date,
            firstDueDate: schedule.firstDueDate,
            maturityDate: schedule.maturityDate,
            principalOutstandingCents: principal,
            interestOutstandingCents: schedule.totalInterestCents,
            totalOutstandingCents: schedule.totalPayableCents,
            status: 'ACTIVE',
            createdBy: userId,
          },
        ],
        { session },
      );
      await this.installments.insertMany(
        schedule.rows.map((r) => ({
          loanId,
          branchId: app.branchId,
          customerId: app.customerId,
          installmentNo: r.installmentNo,
          dueDate: r.dueDate,
          principalDueCents: r.principalCents,
          interestDueCents: r.interestCents,
        })),
        { session },
      );

      const gl = resolveLoanGl(app.product, glMapping);
      const disbursementId = new Types.ObjectId();
      const entry = await this.journal.post(
        {
          date,
          branchId: app.branchId,
          source: 'DISBURSEMENT',
          sourceRef: { type: 'DISBURSEMENT', id: disbursementId, number: disbursementNumber },
          narration: `Loan disbursement ${loanNumber} — ${app.customerName}`,
          lines: [
            { accountCode: gl.loanPrincipal, debitCents: principal, description: `Principal ${loanNumber}` },
            { accountCode: dto.cashAccountCode, creditCents: fees.netDisbursementCents, description: `Paid out ${dto.paymentMethod}${dto.reference ? ` ${dto.reference}` : ''}` },
            { accountCode: gl.processingFeeIncome, creditCents: fees.processingFeeCents, description: 'Processing fee' },
            { accountCode: gl.documentationFeeIncome, creditCents: fees.documentationFeeCents, description: 'Documentation fee' },
          ],
        },
        user,
        session,
      );
      await this.model.create(
        [
          {
            _id: disbursementId,
            disbursementNumber,
            loanId,
            applicationId: app._id,
            customerId: app.customerId,
            branchId: app.branchId,
            date,
            principalCents: principal,
            processingFeeCents: fees.processingFeeCents,
            documentationFeeCents: fees.documentationFeeCents,
            netAmountCents: fees.netDisbursementCents,
            paymentMethod: dto.paymentMethod,
            cashAccountCode: dto.cashAccountCode,
            reference: dto.reference ?? '',
            notes: dto.notes ?? '',
            journalEntryId: entry._id,
            createdBy: userId,
          },
        ],
        { session },
      );
      await this.applications.markDisbursed(app, loanId, user, session);
      // A back-dated disbursement may already have installments in arrears.
      await this.loanState.refresh(loanId, session, today);
      await this.audit.record(
        {
          action: 'loan.disburse',
          entity: 'loans',
          entityId: String(loanId),
          user,
          branchId: app.branchId,
          after: { loanNumber, disbursementNumber, principal, net: fees.netDisbursementCents, date: toDateOnlyString(date), jvNumber: entry.jvNumber },
        },
        session,
      );
      return { loanId, loanNumber, disbursementNumber, app, net: fees.netDisbursementCents };
    });

    this.notifications.safely(
      this.notifications.notifyUsers([result.app.loanOfficerId, result.app.createdBy], {
        type: 'loan.disbursed',
        title: 'Loan disbursed',
        message: `${result.loanNumber} — ${result.app.customerName}: ${formatLkr(result.net)} paid out`,
        level: 'SUCCESS',
        link: `/loans/${String(result.loanId)}`,
      }),
      'loan.disbursed',
    );
    return { loanId: result.loanId, loanNumber: result.loanNumber, disbursementNumber: result.disbursementNumber };
  }

  async list(query: DisbursementQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { ...branchFilter(user, query.branchId) };
    if (query.loanId) filter.loanId = new Types.ObjectId(query.loanId);
    if (query.from || query.to) {
      filter.date = { ...(query.from && { $gte: parseDateOnly(query.from) }), ...(query.to && { $lte: parseDateOnly(query.to) }) };
    }
    if (query.search) filter.disbursementNumber = { $regex: escapeRegex(query.search), $options: 'i' };
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .sort(buildSort(query.sort, ['date', 'principalCents', 'createdAt'], { date: -1, createdAt: -1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('loanId', 'loanNumber customerName customerNumber product.name')
        .populate('branchId', 'code')
        .populate('createdBy', 'fullName')
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  async findById(id: string, user: AuthUser) {
    const doc = await this.model
      .findById(id)
      .populate('loanId', 'loanNumber customerName customerNumber product.name')
      .populate('branchId', 'code name')
      .populate('journalEntryId', 'jvNumber')
      .populate('createdBy', 'fullName')
      .lean()
      .exec();
    if (!doc) throw new NotFoundException('Disbursement not found');
    assertBranchAccess(user, (doc.branchId as unknown as { _id: Types.ObjectId })._id);
    return doc;
  }

  private async assertCashAccount(code: string, session: ClientSession) {
    const account = (await this.accounts.postableByCodes([code], session)).get(code)!;
    if (!account.isCashOrBank) throw new BadRequestException(`GL account ${code} is not a cash or bank account`);
  }
}
