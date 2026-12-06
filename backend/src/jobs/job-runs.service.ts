import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { JobRun } from './job-run.schema.js';

/** A RUNNING row older than this is assumed to belong to a crashed instance and may be taken over. */
const STALE_AFTER_MS = 60 * 60 * 1000;

@Injectable()
export class JobRunsService {
  constructor(@InjectModel(JobRun.name) private readonly model: Model<JobRun>) {}

  /**
   * Claims (job, businessDate). Returns the run id, or null when the job already
   * completed for that date or another instance is running it.
   */
  async acquire(
    job: string,
    businessDate: Date,
    trigger: 'SCHEDULE' | 'MANUAL',
    opts: { userId?: string; allowRerun?: boolean } = {},
  ): Promise<Types.ObjectId | null> {
    const claim = {
      status: 'RUNNING' as const,
      trigger,
      triggeredBy: opts.userId ? new Types.ObjectId(opts.userId) : null,
      startedAt: new Date(),
      finishedAt: null,
      error: '',
      stats: {},
    };
    try {
      const created = await this.model.create({ job, businessDate, ...claim });
      return created._id;
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
    }
    const takeover: Record<string, unknown>[] = [
      { status: 'FAILED' },
      { status: 'RUNNING', startedAt: { $lt: new Date(Date.now() - STALE_AFTER_MS) } },
    ];
    if (opts.allowRerun) takeover.push({ status: 'COMPLETED' });
    const retaken = await this.model
      .findOneAndUpdate(
        { job, businessDate, $or: takeover },
        { $set: claim },
        { returnDocument: 'after' },
      )
      .lean()
      .exec();
    return retaken?._id ?? null;
  }

  async complete(id: Types.ObjectId, stats: Record<string, unknown>): Promise<void> {
    await this.model.updateOne({ _id: id }, { $set: { status: 'COMPLETED', finishedAt: new Date(), stats } }).exec();
  }

  async fail(id: Types.ObjectId, error: string, stats: Record<string, unknown>): Promise<void> {
    await this.model.updateOne({ _id: id }, { $set: { status: 'FAILED', finishedAt: new Date(), error: error.slice(0, 1000), stats } }).exec();
  }

  find(job: string, businessDate: Date) {
    return this.model.findOne({ job, businessDate }).lean().exec();
  }

  recent(job: string, limit = 30) {
    return this.model.find({ job }).sort({ businessDate: -1 }).limit(limit).lean().exec();
  }
}
