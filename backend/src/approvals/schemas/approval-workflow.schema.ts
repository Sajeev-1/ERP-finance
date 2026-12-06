import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';

@Schema({ _id: false })
export class ApprovalTier {
  @Prop({ type: String, required: true }) name: string;
  /** Inclusive upper bound in cents; null = no limit. */
  @Prop({ type: Number, default: null }) maxAmountCents?: number | null;
  @Prop({ type: [String], required: true }) roleCodes: string[];
}
export const ApprovalTierSchema = SchemaFactory.createForClass(ApprovalTier);

/** Amount-based approval authority matrix (one document per workflow type). */
@Schema({ collection: COLLECTIONS.approvalWorkflows, timestamps: true })
export class ApprovalWorkflow {
  @Prop({ type: String, required: true, unique: true }) type: string;
  @Prop({ type: [ApprovalTierSchema], required: true }) tiers: ApprovalTier[];
  /** Whether a credit recommendation is required before approval. */
  @Prop({ type: Boolean, default: true }) requireRecommendation: boolean;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) updatedBy?: Types.ObjectId | null;
}
export const ApprovalWorkflowSchema = SchemaFactory.createForClass(ApprovalWorkflow);
