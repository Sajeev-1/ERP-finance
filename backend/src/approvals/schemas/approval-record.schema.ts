import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';

/** Immutable decision trail of a workflow item (who did what, when, why). */
@Schema({ collection: COLLECTIONS.approvalRecords, timestamps: { createdAt: true, updatedAt: false } })
export class ApprovalRecord {
  @Prop({ type: String, required: true }) entityType: string;
  @Prop({ type: Types.ObjectId, required: true, index: true }) entityId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: String, required: true }) action: string;
  @Prop({ type: String, required: true }) fromStatus: string;
  @Prop({ type: String, required: true }) toStatus: string;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) userId: Types.ObjectId;
  @Prop({ type: String, required: true }) userName: string;
  @Prop({ type: [String], default: [] }) roleCodes: string[];
  @Prop({ type: String, default: '' }) comments: string;
  @Prop({ type: Number, default: null }) amountCents?: number | null;
  createdAt?: Date;
}
export const ApprovalRecordSchema = SchemaFactory.createForClass(ApprovalRecord);
