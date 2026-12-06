import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Cron } from '@nestjs/schedule';
import type { Model } from 'mongoose';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { businessToday, toDateOnlyString } from '../common/utils/dates.js';
import type { AppConfig } from '../config/env.validation.js';
import { TransactionService } from '../database/transaction.service.js';
import { JobRunsService } from '../jobs/job-runs.service.js';
import { LoanEventsService } from './loan-events.service.js';
import { LoanStateService } from './loan-state.service.js';
import { Loan } from './schemas/loan.schema.js';

const JOB = 'ARREARS';

export interface ArrearsRunResult {
  status: 'COMPLETED' | 'SKIPPED';
  businessDate: string;
  stats: Record<string, unknown>;
}

/**
 * Daily end-of-day lending job: accrues default interest on overdue
 * installments (after grace days) and refreshes DPD / arrears bucket of every
 * active loan. Idempotent per business date and safe with several instances
 * (claimed through job_runs); re-running only charges days not yet charged.
 */
@Injectable()
export class ArrearsJobService {
  private readonly logger = new Logger(ArrearsJobService.name);
  private readonly config: AppConfig;

  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    private readonly loanState: LoanStateService,
    private readonly jobRuns: JobRunsService,
    private readonly tx: TransactionService,
    private readonly events: LoanEventsService,
    config: ConfigService,
  ) {
    this.config = config.getOrThrow<AppConfig>('app');
  }

  /** 00:30 Sri Lanka time, after the business day has rolled over. */
  @Cron('30 0 * * *', { name: 'arrears-daily', timeZone: 'Asia/Colombo' })
  async scheduled(): Promise<void> {
    if (this.config.nodeEnv === 'test') return;
    try {
      const result = await this.run('SCHEDULE');
      this.logger.log({ result }, 'Arrears job finished');
    } catch (err) {
      this.logger.error({ err }, 'Arrears job failed');
    }
  }

  async run(trigger: 'SCHEDULE' | 'MANUAL', user?: AuthUser): Promise<ArrearsRunResult> {
    const businessDate = businessToday(this.config.businessTimezone);
    const runId = await this.jobRuns.acquire(JOB, businessDate, trigger, { userId: user?.id, allowRerun: trigger === 'MANUAL' });
    if (!runId) {
      const existing = await this.jobRuns.find(JOB, businessDate);
      return { status: 'SKIPPED', businessDate: toDateOnlyString(businessDate), stats: existing?.stats ?? {} };
    }
    const stats = { loansProcessed: 0, penaltyChargedCents: 0, failures: 0, loansInArrears: 0 };
    try {
      const cursor = this.loans.find({ status: 'ACTIVE', isDeleted: { $ne: true } }).select('_id loanNumber').lean().cursor();
      for await (const loan of cursor) {
        try {
          stats.penaltyChargedCents += await this.tx.run(async (session) => {
            await this.loanState.lock(loan._id, session);
            const charged = await this.loanState.accruePenalties(loan._id, session, businessDate);
            await this.loanState.refresh(loan._id, session, businessDate);
            return charged;
          });
          stats.loansProcessed++;
        } catch (err) {
          stats.failures++;
          this.logger.warn({ err, loanNumber: loan.loanNumber }, 'Arrears processing failed for loan');
        }
      }
      stats.loansInArrears = await this.loans.countDocuments({ status: 'ACTIVE', dpd: { $gt: 0 } }).exec();
      await this.jobRuns.complete(runId, stats);
    } catch (err) {
      await this.jobRuns.fail(runId, (err as Error).message, stats);
      throw err;
    }
    await this.events.emit('arrears.completed', { businessDate });
    return { status: 'COMPLETED', businessDate: toDateOnlyString(businessDate), stats };
  }

  recentRuns() {
    return this.jobRuns.recent(JOB);
  }
}
