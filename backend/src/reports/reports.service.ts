import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { branchFilter } from '../common/branch-scope.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { businessToday, diffDays, parseDateOnly, startOfMonthUtc } from '../common/utils/dates.js';
import { fromCents } from '../common/utils/money.js';
import type { CsvColumn } from '../common/utils/csv.js';
import { Disbursement } from '../disbursements/schemas/disbursement.schema.js';
import { Loan } from '../loans/schemas/loan.schema.js';
import { Repayment } from '../repayments/schemas/repayment.schema.js';
import { SettingsService } from '../settings/settings.service.js';
import type { ReportQueryDto } from './dto/report.dto.js';

/** Hard ceiling for one report; larger extracts should be narrowed by branch or date. */
const MAX_ROWS = 20_000;

export interface Report<T> {
  name: string;
  title: string;
  generatedAt: Date;
  filters: Record<string, unknown>;
  rows: T[];
  totals: Record<string, number>;
  truncated: boolean;
  columns: CsvColumn<T>[];
}

type Row = Record<string, unknown>;
const money = (key: string) => (r: Row) => fromCents(Number(r[key] ?? 0)).toFixed(2);
const text = (key: string) => (r: Row) => r[key];
const ref = (key: string, field: string) => (r: Row) => (r[key] as Row | null)?.[field] ?? '';

@Injectable()
export class ReportsService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Disbursement.name) private readonly disbursements: Model<Disbursement>,
    @InjectModel(Repayment.name) private readonly repayments: Model<Repayment>,
    private readonly settings: SettingsService,
  ) {}

  /** Active loan book with balances and arrears position. */
  async portfolio(q: ReportQueryDto, user: AuthUser): Promise<Report<Row>> {
    const filter: Record<string, unknown> = { ...this.loanFilter(q, user), status: 'ACTIVE' };
    const rows = (await this.loans
      .find(filter)
      .select('loanNumber customerName customerNumber branchId product.name disbursementDate maturityDate principalCents principalOutstandingCents interestOutstandingCents penaltyOutstandingCents totalOutstandingCents arrearsAmountCents dpd arrearsBucket loanOfficerId')
      .sort({ loanNumber: 1 })
      .limit(MAX_ROWS + 1)
      .populate('branchId', 'code')
      .populate('loanOfficerId', 'fullName')
      .lean()
      .exec()) as unknown as Row[];
    return this.build('portfolio', 'Loan portfolio', q, rows, ['principalCents', 'principalOutstandingCents', 'interestOutstandingCents', 'penaltyOutstandingCents', 'totalOutstandingCents', 'arrearsAmountCents'], [
      { header: 'Loan No', value: text('loanNumber') },
      { header: 'Customer', value: text('customerName') },
      { header: 'Customer No', value: text('customerNumber') },
      { header: 'Branch', value: ref('branchId', 'code') },
      { header: 'Product', value: (r) => (r.product as Row)?.name },
      { header: 'Officer', value: ref('loanOfficerId', 'fullName') },
      { header: 'Disbursed', value: text('disbursementDate') },
      { header: 'Maturity', value: text('maturityDate') },
      { header: 'Principal', value: money('principalCents') },
      { header: 'Principal O/S', value: money('principalOutstandingCents') },
      { header: 'Interest O/S', value: money('interestOutstandingCents') },
      { header: 'Penalty O/S', value: money('penaltyOutstandingCents') },
      { header: 'Total O/S', value: money('totalOutstandingCents') },
      { header: 'Arrears', value: money('arrearsAmountCents') },
      { header: 'DPD', value: text('dpd') },
      { header: 'Bucket', value: text('arrearsBucket') },
    ]);
  }

  async disbursementRegister(q: ReportQueryDto, user: AuthUser): Promise<Report<Row>> {
    const { from, to } = this.range(q);
    const filter: Record<string, unknown> = { ...branchFilter(user, q.branchId), date: { $gte: from, $lte: to } };
    if (q.productId || q.officerId) filter.loanId = { $in: await this.loanIdsFor(q, user) };
    const rows = (await this.disbursements
      .find(filter)
      .sort({ date: 1, disbursementNumber: 1 })
      .limit(MAX_ROWS + 1)
      .populate('loanId', 'loanNumber customerName customerNumber product.name')
      .populate('branchId', 'code')
      .populate('createdBy', 'fullName')
      .lean()
      .exec()) as unknown as Row[];
    return this.build('disbursements', 'Disbursement register', q, rows, ['principalCents', 'processingFeeCents', 'documentationFeeCents', 'netAmountCents'], [
      { header: 'Date', value: text('date') },
      { header: 'Voucher', value: text('disbursementNumber') },
      { header: 'Loan No', value: ref('loanId', 'loanNumber') },
      { header: 'Customer', value: ref('loanId', 'customerName') },
      { header: 'Product', value: (r) => ((r.loanId as Row)?.product as Row)?.name },
      { header: 'Branch', value: ref('branchId', 'code') },
      { header: 'Principal', value: money('principalCents') },
      { header: 'Processing fee', value: money('processingFeeCents') },
      { header: 'Documentation fee', value: money('documentationFeeCents') },
      { header: 'Net paid', value: money('netAmountCents') },
      { header: 'Method', value: text('paymentMethod') },
      { header: 'Reference', value: text('reference') },
      { header: 'By', value: ref('createdBy', 'fullName') },
    ]);
  }

  /** Receipts in the period (reversed receipts are listed but excluded from totals). */
  async collectionRegister(q: ReportQueryDto, user: AuthUser): Promise<Report<Row>> {
    const { from, to } = this.range(q);
    const filter: Record<string, unknown> = { ...branchFilter(user, q.branchId), paymentDate: { $gte: from, $lte: to } };
    if (q.productId || q.officerId) filter.loanId = { $in: await this.loanIdsFor(q, user) };
    const rows = (await this.repayments
      .find(filter)
      .select('-allocations')
      .sort({ paymentDate: 1, receiptNumber: 1 })
      .limit(MAX_ROWS + 1)
      .populate('customerId', 'fullName customerNumber')
      .populate('branchId', 'code')
      .populate('createdBy', 'fullName')
      .lean()
      .exec()) as unknown as Row[];
    const report = this.build('collections', 'Collection register', q, rows, [], [
      { header: 'Date', value: text('paymentDate') },
      { header: 'Receipt', value: text('receiptNumber') },
      { header: 'Loan No', value: text('loanNumber') },
      { header: 'Customer', value: ref('customerId', 'fullName') },
      { header: 'Branch', value: ref('branchId', 'code') },
      { header: 'Amount', value: money('amountCents') },
      { header: 'Principal', value: money('principalCents') },
      { header: 'Interest', value: money('interestCents') },
      { header: 'Penalty', value: money('penaltyCents') },
      { header: 'Method', value: text('paymentMethod') },
      { header: 'Reference', value: text('reference') },
      { header: 'Status', value: text('status') },
      { header: 'By', value: ref('createdBy', 'fullName') },
    ]);
    const posted = report.rows.filter((r) => r.status === 'POSTED');
    report.totals = this.totals(posted, ['amountCents', 'principalCents', 'interestCents', 'penaltyCents']);
    report.totals.receipts = posted.length;
    report.totals.reversed = report.rows.length - posted.length;
    return report;
  }

  /** Loans in arrears with ageing, plus a summary by bucket. */
  async arrearsAgeing(q: ReportQueryDto, user: AuthUser): Promise<Report<Row> & { buckets: Array<Record<string, unknown>> }> {
    const filter: Record<string, unknown> = { ...this.loanFilter(q, user), status: 'ACTIVE', dpd: { $gte: Math.max(1, q.minDpd ?? 1) } };
    const rows = (await this.loans
      .find(filter)
      .select('loanNumber customerName customerNumber customerId branchId product.name principalOutstandingCents totalOutstandingCents arrearsAmountCents overdueInstallments dpd arrearsBucket lastPaymentDate lastPaymentAmountCents collectionOfficerId')
      .sort({ dpd: -1 })
      .limit(MAX_ROWS + 1)
      .populate('customerId', 'mobile')
      .populate('branchId', 'code')
      .populate('collectionOfficerId', 'fullName')
      .lean()
      .exec()) as unknown as Row[];
    const today = businessToday();
    const report = this.build('arrears-ageing', 'Arrears ageing', q, rows, ['principalOutstandingCents', 'totalOutstandingCents', 'arrearsAmountCents'], [
      { header: 'Loan No', value: text('loanNumber') },
      { header: 'Customer', value: text('customerName') },
      { header: 'Mobile', value: ref('customerId', 'mobile') },
      { header: 'Branch', value: ref('branchId', 'code') },
      { header: 'Product', value: (r) => (r.product as Row)?.name },
      { header: 'Principal O/S', value: money('principalOutstandingCents') },
      { header: 'Total O/S', value: money('totalOutstandingCents') },
      { header: 'Arrears', value: money('arrearsAmountCents') },
      { header: 'Overdue inst.', value: text('overdueInstallments') },
      { header: 'DPD', value: text('dpd') },
      { header: 'Bucket', value: text('arrearsBucket') },
      { header: 'Last payment', value: text('lastPaymentDate') },
      { header: 'Days since payment', value: (r) => (r.lastPaymentDate ? diffDays(today, r.lastPaymentDate as Date) : '') },
      { header: 'Collector', value: ref('collectionOfficerId', 'fullName') },
    ]);
    const { arrearsBuckets } = await this.settings.section('lending');
    const buckets = arrearsBuckets
      .filter((b) => b.code !== 'CURRENT')
      .map((b) => {
        const inBucket = report.rows.filter((r) => r.arrearsBucket === b.code);
        return { code: b.code, label: b.label, loans: inBucket.length, ...this.totals(inBucket, ['principalOutstandingCents', 'arrearsAmountCents']) };
      });
    return { ...report, buckets };
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private loanFilter(q: ReportQueryDto, user: AuthUser): Record<string, unknown> {
    const filter: Record<string, unknown> = { ...branchFilter(user, q.branchId), isDeleted: { $ne: true } };
    if (q.productId) filter.productId = new Types.ObjectId(q.productId);
    if (q.officerId) filter.$or = [{ loanOfficerId: new Types.ObjectId(q.officerId) }, { collectionOfficerId: new Types.ObjectId(q.officerId) }];
    if (q.bucket) filter.arrearsBucket = q.bucket;
    return filter;
  }

  private async loanIdsFor(q: ReportQueryDto, user: AuthUser): Promise<Types.ObjectId[]> {
    const loans = await this.loans.find(this.loanFilter(q, user)).select('_id').lean().exec();
    return loans.map((l) => l._id);
  }

  private range(q: ReportQueryDto): { from: Date; to: Date } {
    const today = businessToday();
    const from = q.from ? parseDateOnly(q.from) : startOfMonthUtc(today);
    const to = q.to ? parseDateOnly(q.to) : today;
    if (from > to) throw new BadRequestException('"from" must not be after "to"');
    if (diffDays(to, from) > 366) throw new BadRequestException('The date range cannot exceed one year');
    return { from, to };
  }

  private totals(rows: Row[], keys: string[]): Record<string, number> {
    return Object.fromEntries(keys.map((k) => [k, rows.reduce((s, r) => s + Number(r[k] ?? 0), 0)]));
  }

  private build(name: string, title: string, q: ReportQueryDto, rows: Row[], sumKeys: string[], columns: CsvColumn<Row>[]): Report<Row> {
    const truncated = rows.length > MAX_ROWS;
    const kept = truncated ? rows.slice(0, MAX_ROWS) : rows;
    const { format: _format, ...filters } = q;
    return { name, title, generatedAt: new Date(), filters, rows: kept, totals: { count: kept.length, ...this.totals(kept, sumKeys) }, truncated, columns };
  }
}
