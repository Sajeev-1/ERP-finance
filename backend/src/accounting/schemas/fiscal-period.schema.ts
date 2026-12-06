import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';

/** Monthly accounting period. Postings into a CLOSED period are rejected. */
@Schema({ collection: COLLECTIONS.fiscalPeriods, timestamps: true })
export class FiscalPeriod {
  @Prop({ type: String, required: true }) fiscalYear: string;
  @Prop({ type: String, required: true }) name: string;
  @Prop({ type: Date, required: true }) startDate: Date;
  @Prop({ type: Date, required: true }) endDate: Date;
  @Prop({ type: String, enum: ['OPEN', 'CLOSED'], default: 'OPEN' }) status: 'OPEN' | 'CLOSED';
  @Prop({ type: Date, default: null }) closedAt?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) closedBy?: Types.ObjectId | null;
}
export const FiscalPeriodSchema = SchemaFactory.createForClass(FiscalPeriod);
FiscalPeriodSchema.index({ startDate: 1 }, { unique: true });
