import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { branchFilter, hasPermission } from '../common/branch-scope.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { addMonthsUtc, businessToday, startOfMonthUtc } from '../common/utils/dates.js';
import { COLLECTIONS } from '../database/collections.js';
import { Customer } from '../customers/schemas/customer.schema.js';
import { Disbursement } from '../disbursements/schemas/disbursement.schema.js';
import { Inquiry } from '../inquiries/schemas/inquiry.schema.js';
import { LoanApplication } from '../loans/schemas/loan-application.schema.js';
import { Loan } from '../loans/schemas/loan.schema.js';
import { Repayment } from '../repayments/schemas/repayment.schema.js';
import { SettingsService } from '../settings/settings.service.js';

const ACTIVE = { status: 'ACTIVE', isDeleted: { $ne: true } };
const ratio = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 10_000) / 100 : 0);

/** Role-aware KPIs: each section is included only if the user may see the underlying module. */
@Injectable()
export class DashboardService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(LoanApplication.name) private readonly applications: Model<LoanApplication>,
    @InjectModel(Disbursement.name) private readonly disbursements: Model<Disbursement>,
    @InjectModel(Repayment.name) private readonly repayments: Model<Repayment>,
    @InjectModel(Customer.name) private readonly customers: Model<Customer>,
    @InjectModel(Inquiry.name) private readonly inquiries: Model<Inquiry>,
    private readonly settings: SettingsService,
  ) {}

  async summary(user: AuthUser, branchId?: string) {
    const scope = branchFilter(user, branchId);
    const today = businessToday();
    const monthStart = startOfMonthUtc(today);
    const [lending, customers, frontOffice] = await Promise.all([
      hasPermission(user, 'loans.read') ? this.lending(scope, today, monthStart, !branchId && user.allBranches) : null,
      hasPermission(user, 'customers.read') ? this.customerStats(scope, monthStart) : null,
      hasPermission(user, 'inquiries.read') ? this.inquiryStats(scope, today) : null,
    ]);
    return { asOf: today, lending, customers, frontOffice };
  }

  private async lending(scope: Record<string, unknown>, today: Date, monthStart: Date, includeBranches: boolean) {
    const { nplThresholdDpd, arrearsBuckets } = await this.settings.section('lending');
    const trendStart = startOfMonthUtc(addMonthsUtc(today, -11));
    const [portfolio, disbursedMtd, collectedMtd, pipeline, disbTrend, collTrend, byProduct, buckets, byBranch] = await Promise.all([
      this.loans
        .aggregate<Record<string, number>>([
          { $match: { ...scope, ...ACTIVE } },
          {
            $group: {
              _id: null,
              activeLoans: { $sum: 1 },
              principalOutstandingCents: { $sum: '$principalOutstandingCents' },
              totalOutstandingCents: { $sum: '$totalOutstandingCents' },
              arrearsCents: { $sum: '$arrearsAmountCents' },
              loansInArrears: { $sum: { $cond: [{ $gt: ['$dpd', 0] }, 1, 0] } },
              par30Cents: { $sum: { $cond: [{ $gt: ['$dpd', 30] }, '$principalOutstandingCents', 0] } },
              nplCents: { $sum: { $cond: [{ $gte: ['$dpd', nplThresholdDpd] }, '$principalOutstandingCents', 0] } },
            },
          },
        ])
        .exec(),
      this.sum(this.disbursements, { ...scope, date: { $gte: monthStart } }, '$principalCents'),
      this.sum(this.repayments, { ...scope, status: 'POSTED', paymentDate: { $gte: monthStart } }, '$amountCents'),
      this.applications
        .aggregate<{ _id: string; count: number; amountCents: number }>([
          { $match: { ...scope, isDeleted: { $ne: true }, status: { $in: ['SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED', 'APPROVED', 'RETURNED'] } } },
          { $group: { _id: '$status', count: { $sum: 1 }, amountCents: { $sum: { $ifNull: ['$approvedAmountCents', '$requestedAmountCents'] } } } },
        ])
        .exec(),
      this.monthly(this.disbursements, { ...scope, date: { $gte: trendStart } }, '$date', '$principalCents'),
      this.monthly(this.repayments, { ...scope, status: 'POSTED', paymentDate: { $gte: trendStart } }, '$paymentDate', '$amountCents'),
      this.loans
        .aggregate<{ _id: string; loans: number; outstandingCents: number }>([
          { $match: { ...scope, ...ACTIVE } },
          { $group: { _id: '$product.name', loans: { $sum: 1 }, outstandingCents: { $sum: '$principalOutstandingCents' } } },
          { $sort: { outstandingCents: -1 } },
        ])
        .exec(),
      this.loans
        .aggregate<{ _id: string; loans: number; outstandingCents: number; arrearsCents: number }>([
          { $match: { ...scope, ...ACTIVE } },
          { $group: { _id: '$arrearsBucket', loans: { $sum: 1 }, outstandingCents: { $sum: '$principalOutstandingCents' }, arrearsCents: { $sum: '$arrearsAmountCents' } } },
        ])
        .exec(),
      includeBranches
        ? this.loans
            .aggregate<{ code: string; name: string; loans: number; outstandingCents: number; par30Cents: number }>([
              { $match: ACTIVE },
              {
                $group: {
                  _id: '$branchId',
                  loans: { $sum: 1 },
                  outstandingCents: { $sum: '$principalOutstandingCents' },
                  par30Cents: { $sum: { $cond: [{ $gt: ['$dpd', 30] }, '$principalOutstandingCents', 0] } },
                },
              },
              { $lookup: { from: COLLECTIONS.branches, localField: '_id', foreignField: '_id', as: 'branch' } },
              { $unwind: '$branch' },
              { $project: { _id: 0, branchId: '$_id', code: '$branch.code', name: '$branch.name', loans: 1, outstandingCents: 1, par30Cents: 1 } },
              { $sort: { outstandingCents: -1 } },
            ])
            .exec()
        : Promise.resolve(null),
    ]);

    const p = portfolio[0] ?? { activeLoans: 0, principalOutstandingCents: 0, totalOutstandingCents: 0, arrearsCents: 0, loansInArrears: 0, par30Cents: 0, nplCents: 0 };
    const months = Array.from({ length: 12 }, (_, i) => {
      const d = addMonthsUtc(trendStart, i);
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    });
    const disbBy = new Map(disbTrend.map((t) => [t._id, t.total]));
    const collBy = new Map(collTrend.map((t) => [t._id, t.total]));
    const bucketBy = new Map(buckets.map((b) => [b._id, b]));
    return {
      portfolio: {
        activeLoans: p.activeLoans,
        principalOutstandingCents: p.principalOutstandingCents,
        totalOutstandingCents: p.totalOutstandingCents,
        arrearsCents: p.arrearsCents,
        loansInArrears: p.loansInArrears,
        par30Percent: ratio(p.par30Cents, p.principalOutstandingCents),
        nplPercent: ratio(p.nplCents, p.principalOutstandingCents),
      },
      monthToDate: { disbursedCents: disbursedMtd, collectedCents: collectedMtd },
      pipeline: Object.fromEntries(pipeline.map((s) => [s._id, { count: s.count, amountCents: s.amountCents }])),
      trend: months.map((m) => ({ month: m, disbursedCents: disbBy.get(m) ?? 0, collectedCents: collBy.get(m) ?? 0 })),
      byProduct: byProduct.map((b) => ({ product: b._id, loans: b.loans, outstandingCents: b.outstandingCents })),
      arrearsBuckets: arrearsBuckets.map((b) => ({
        code: b.code,
        label: b.label,
        loans: bucketBy.get(b.code)?.loans ?? 0,
        outstandingCents: bucketBy.get(b.code)?.outstandingCents ?? 0,
        arrearsCents: bucketBy.get(b.code)?.arrearsCents ?? 0,
      })),
      byBranch: byBranch?.map((b) => ({ ...b, par30Percent: ratio(b.par30Cents, b.outstandingCents) })) ?? null,
    };
  }

  private async customerStats(scope: Record<string, unknown>, monthStart: Date) {
    const base = { ...scope, isDeleted: { $ne: true } };
    const [total, newThisMonth, kycPending] = await Promise.all([
      this.customers.countDocuments({ ...base, status: 'ACTIVE' }).exec(),
      this.customers.countDocuments({ ...base, createdAt: { $gte: monthStart } }).exec(),
      this.customers.countDocuments({ ...base, 'kyc.status': 'SUBMITTED' }).exec(),
    ]);
    return { activeCustomers: total, newThisMonth, kycPendingVerification: kycPending };
  }

  private async inquiryStats(scope: Record<string, unknown>, today: Date) {
    const open: Record<string, unknown> = { ...scope, isDeleted: { $ne: true }, status: { $in: ['NEW', 'CONTACTED', 'FOLLOW_UP'] } };
    const [openInquiries, followUpsDue] = await Promise.all([
      this.inquiries.countDocuments(open).exec(),
      this.inquiries.countDocuments({ ...open, nextFollowUpDate: { $lte: today } }).exec(),
    ]);
    return { openInquiries, followUpsDue };
  }

  private async sum<T>(model: Model<T>, match: Record<string, unknown>, field: string): Promise<number> {
    const [row] = await model.aggregate<{ total: number }>([{ $match: match }, { $group: { _id: null, total: { $sum: field } } }]).exec();
    return row?.total ?? 0;
  }

  private monthly<T>(model: Model<T>, match: Record<string, unknown>, dateField: string, amountField: string) {
    return model
      .aggregate<{ _id: string; total: number }>([
        { $match: match },
        { $group: { _id: { $dateToString: { format: '%Y-%m', date: dateField } }, total: { $sum: amountField } } },
      ])
      .exec();
  }
}
