import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { assertBranchAccess, branchFilter } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { escapeRegex } from '../common/utils/text.js';
import { CustomersService } from '../customers/customers.service.js';
import { Disbursement } from '../disbursements/schemas/disbursement.schema.js';
import { Repayment } from '../repayments/schemas/repayment.schema.js';
import type { LoanQueryDto } from './dto/loan.dto.js';
import { LoanInstallment } from './schemas/loan-installment.schema.js';
import { Loan } from './schemas/loan.schema.js';
import { formatLkr } from '../common/utils/money.js';

export type LoanLean = Loan & { _id: Types.ObjectId };

export interface StatementLine {
  date: Date;
  type: 'DISBURSEMENT' | 'RECEIPT' | 'RECEIPT_REVERSAL';
  reference: string;
  description: string;
  debitCents: number;
  creditCents: number;
  principalCents: number;
  interestCents: number;
  penaltyCents: number;
  principalBalanceCents: number;
}

@Injectable()
export class LoansService {
  constructor(
    @InjectModel(Loan.name) private readonly model: Model<Loan>,
    @InjectModel(LoanInstallment.name) private readonly installments: Model<LoanInstallment>,
    @InjectModel(Repayment.name) private readonly repayments: Model<Repayment>,
    @InjectModel(Disbursement.name) private readonly disbursements: Model<Disbursement>,
    private readonly customers: CustomersService,
  ) {}

  async list(query: LoanQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, ...branchFilter(user, query.branchId) };
    if (query.status) filter.status = query.status;
    if (query.customerId) filter.customerId = new Types.ObjectId(query.customerId);
    if (query.productId) filter.productId = new Types.ObjectId(query.productId);
    if (query.loanOfficerId) filter.loanOfficerId = new Types.ObjectId(query.loanOfficerId);
    if (query.collectionOfficerId) filter.collectionOfficerId = new Types.ObjectId(query.collectionOfficerId);
    if (query.arrearsBucket) filter.arrearsBucket = query.arrearsBucket;
    if (query.minDpd !== undefined) filter.dpd = { $gte: query.minDpd };
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [{ loanNumber: rx }, { customerName: rx }, { customerNumber: rx }];
    }
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .select('-product.glMapping -product.requiredDocuments')
        .sort(
          buildSort(query.sort, ['disbursementDate', 'principalCents', 'totalOutstandingCents', 'dpd', 'nextDueDate', 'loanNumber'], {
            disbursementDate: -1,
            createdAt: -1,
          }),
        )
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('branchId', 'code')
        .populate('loanOfficerId collectionOfficerId', 'fullName')
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  async getScoped(id: string | Types.ObjectId, user: AuthUser): Promise<LoanLean> {
    const loan = await this.model
      .findOne({ _id: new Types.ObjectId(String(id)), ...NOT_DELETED })
      .lean()
      .exec();
    if (!loan) throw new NotFoundException('Loan not found');
    assertBranchAccess(user, loan.branchId);
    return loan as LoanLean;
  }

  async findById(id: string, user: AuthUser) {
    await this.getScoped(id, user);
    const loan = await this.model
      .findById(id)
      .populate('branchId', 'code name')
      .populate('customerId', 'customerNumber fullName nic mobile address kyc.status kyc.riskRating')
      .populate('applicationId', 'applicationNumber guarantors collateral purpose approvedBy approvedAt')
      .populate('loanOfficerId collectionOfficerId createdBy', 'fullName')
      .lean()
      .exec();
    const customer = loan!.customerId as unknown as { nic?: string | null } | null;
    if (customer) Object.assign(customer, this.customers.present(customer, user));
    const disbursement = await this.disbursements.findOne({ loanId: loan!._id }).populate('journalEntryId', 'jvNumber').lean().exec();
    return { ...loan, disbursement };
  }

  async schedule(id: string, user: AuthUser) {
    const loan = await this.getScoped(id, user);
    return this.installments.find({ loanId: loan._id }).sort({ installmentNo: 1 }).lean().exec();
  }

  async receipts(id: string, user: AuthUser) {
    const loan = await this.getScoped(id, user);
    return this.repayments
      .find({ loanId: loan._id })
      .select('-allocations')
      .sort({ paymentDate: -1, createdAt: -1 })
      .populate('createdBy reversedBy', 'fullName')
      .lean()
      .exec();
  }

  /** Chronological account statement with the running principal balance. */
  async statement(id: string, user: AuthUser) {
    const loan = await this.getScoped(id, user);
    const [disbursement, receipts] = await Promise.all([
      this.disbursements.findOne({ loanId: loan._id }).lean().exec(),
      this.repayments.find({ loanId: loan._id }).sort({ paymentDate: 1, createdAt: 1 }).lean().exec(),
    ]);
    const events: Omit<StatementLine, 'principalBalanceCents'>[] = [];
    if (disbursement) {
      events.push({
        date: disbursement.date,
        type: 'DISBURSEMENT',
        reference: disbursement.disbursementNumber,
        description: `Loan disbursed (net ${formatLkr(disbursement.netAmountCents)} after fees)`,
        debitCents: disbursement.principalCents,
        creditCents: 0,
        principalCents: disbursement.principalCents,
        interestCents: 0,
        penaltyCents: 0,
      });
    }
    for (const r of receipts) {
      events.push({
        date: r.paymentDate,
        type: 'RECEIPT',
        reference: r.receiptNumber,
        description: `Receipt (${r.paymentMethod.replace('_', ' ').toLowerCase()})`,
        debitCents: 0,
        creditCents: r.amountCents,
        principalCents: -r.principalCents,
        interestCents: r.interestCents,
        penaltyCents: r.penaltyCents,
      });
      if (r.status === 'REVERSED' && r.reversedAt) {
        events.push({
          date: r.reversedAt,
          type: 'RECEIPT_REVERSAL',
          reference: r.receiptNumber,
          description: `Receipt reversed: ${r.reversalReason}`,
          debitCents: r.amountCents,
          creditCents: 0,
          principalCents: r.principalCents,
          interestCents: -r.interestCents,
          penaltyCents: -r.penaltyCents,
        });
      }
    }
    events.sort((a, b) => a.date.getTime() - b.date.getTime());
    let balance = 0;
    const lines: StatementLine[] = events.map((e) => {
      balance += e.principalCents;
      return { ...e, principalBalanceCents: balance };
    });
    return {
      loan: {
        loanNumber: loan.loanNumber,
        customerName: loan.customerName,
        customerNumber: loan.customerNumber,
        product: loan.product.name,
        principalCents: loan.principalCents,
        disbursementDate: loan.disbursementDate,
        maturityDate: loan.maturityDate,
        status: loan.status,
      },
      lines,
      summary: {
        totalPaidCents: loan.totalPaidCents,
        principalOutstandingCents: loan.principalOutstandingCents,
        interestOutstandingCents: loan.interestOutstandingCents,
        penaltyOutstandingCents: loan.penaltyOutstandingCents,
        totalOutstandingCents: loan.totalOutstandingCents,
        arrearsAmountCents: loan.arrearsAmountCents,
        dpd: loan.dpd,
      },
    };
  }
}
