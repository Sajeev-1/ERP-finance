import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { COLLECTIONS } from '../database/collections.js';

export const JOB_RUN_STATUSES = ['RUNNING', 'COMPLETED', 'FAILED'] as const;

/** One row per (job, business date): guarantees a scheduled job runs once even with several app instances. */
@Schema({ collection: COLLECTIONS.jobRuns, timestamps: true })
export class JobRun {
  @Prop({ type: String, required: true }) job: string;
  @Prop({ type: Date, required: true }) businessDate: Date;
  @Prop({ type: String, enum: JOB_RUN_STATUSES, required: true }) status: (typeof JOB_RUN_STATUSES)[number];
  @Prop({ type: String, enum: ['SCHEDULE', 'MANUAL'], required: true }) trigger: 'SCHEDULE' | 'MANUAL';
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) triggeredBy?: Types.ObjectId | null;
  @Prop({ type: Date, required: true }) startedAt: Date;
  @Prop({ type: Date, default: null }) finishedAt?: Date | null;
  @Prop({ type: Object, default: {} }) stats: Record<string, unknown>;
  @Prop({ type: String, default: '' }) error: string;
}
export const JobRunSchema = SchemaFactory.createForClass(JobRun);
JobRunSchema.index({ job: 1, businessDate: 1 }, { unique: true });
