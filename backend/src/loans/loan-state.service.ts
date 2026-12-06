import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { businessToday } from '../common/utils/dates.js';
import { SettingsService } from '../settings/settings.service.js';
import { computeLoanState, penaltyToAccrue } from './engine/loan-state.js';
import { LoanInstallment } from './schemas/loan-installment.schema.js';
import { Loan } from './schemas/loan.schema.js';

/** Keeps the stored loan balances/arrears consistent with its installments. */
@Injectable()
export class LoanStateService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(LoanInstallment.name) private readonly installments: Model<LoanInstallment>,
    private readonly settings: SettingsService,
  ) {}

  /** Serializes concurrent money movements on one loan (write conflict → transaction retry). */
  async lock(loanId: Types.ObjectId, session: ClientSession) {
    const loan = await this.loans
      .findOneAndUpdate({ _id: loanId }, { $inc: { lockVersion: 1 } }, { session, returnDocument: 'after' })
      .lean()
      .exec();
    return loan;
  }

  async refresh(loanId: Types.ObjectId, session?: ClientSession, today: Date = businessToday()): Promise<void> {
    const { arrearsBuckets } = await this.settings.section('lending');
    const rows = await this.installments.find({ loanId }).session(session ?? null).lean().exec();
    const state = computeLoanState(
      rows.map((r) => ({ ...r, id: String(r._id) })),
      today,
      arrearsBuckets,
    );
    const byStatus = new Map(state.installmentStatuses.map((s) => [s.id, s.status]));
    const ops = rows
      .filter((r) => byStatus.get(String(r._id)) !== r.status)
      .map((r) => {
        const status = byStatus.get(String(r._id))!;
        return {
          updateOne: {
            filter: { _id: r._id },
            update: { $set: { status, paidAt: status === 'PAID' ? (r.paidAt ?? new Date()) : null } },
          },
        };
      });
    if (ops.length) await this.installments.bulkWrite(ops, { session });

    const { installmentStatuses: _s, isFullyPaid, ...fields } = state;
    const loan = await this.loans.findById(loanId).session(session ?? null).select('status').lean().exec();
    const update: Record<string, unknown> = { ...fields, stateRefreshedOn: today };
    if (isFullyPaid && loan?.status === 'ACTIVE') {
      update.status = 'CLOSED';
      update.closedAt = new Date();
    } else if (!isFullyPaid && loan?.status === 'CLOSED') {
      // e.g. a receipt was reversed after closure
      update.status = 'ACTIVE';
      update.closedAt = null;
    }
    await this.loans.updateOne({ _id: loanId }, { $set: update }, { session }).exec();
  }

  /** Charges penalty on overdue installments of one loan up to `today`. Returns cents charged. */
  async accruePenalties(loanId: Types.ObjectId, session: ClientSession, today: Date = businessToday()): Promise<number> {
    const loan = await this.loans.findById(loanId).session(session).select('product status').lean().exec();
    if (!loan || loan.status !== 'ACTIVE') return 0;
    const { penaltyRatePerMonth, graceDays } = loan.product;
    if (!penaltyRatePerMonth) return 0;
    const overdue = await this.installments
      .find({ loanId, dueDate: { $lt: today }, status: { $ne: 'PAID' } })
      .session(session)
      .lean()
      .exec();
    let charged = 0;
    const ops = [];
    for (const inst of overdue) {
      const unpaid = inst.principalDueCents - inst.principalPaidCents + (inst.interestDueCents - inst.interestPaidCents);
      const { penaltyCents, accruedThrough } = penaltyToAccrue(
        { dueDate: inst.dueDate, unpaidCents: unpaid, accruedThrough: inst.penaltyAccruedThrough ?? null },
        today,
        penaltyRatePerMonth,
        graceDays,
      );
      if (penaltyCents > 0) {
        charged += penaltyCents;
        ops.push({ updateOne: { filter: { _id: inst._id }, update: { $inc: { penaltyChargedCents: penaltyCents }, $set: { penaltyAccruedThrough: accruedThrough } } } });
      }
    }
    if (ops.length) await this.installments.bulkWrite(ops, { session });
    return charged;
  }
}
