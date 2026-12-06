import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';

/** Immutable history of KYC decisions. */
@Schema({ collection: COLLECTIONS.kycReviews, timestamps: { createdAt: true, updatedAt: false } })
export class KycReview {
  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true }) customerId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: String, enum: ['SUBMIT', 'VERIFY', 'REJECT', 'RESET'], required: true }) action: string;
  @Prop({ type: String, default: null }) riskRating?: string | null;
  @Prop({ type: Boolean, default: null }) isPep?: boolean | null;
  @Prop({ type: String, default: '' }) remarks: string;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) userId: Types.ObjectId;
  @Prop({ type: String, required: true }) userName: string;
  createdAt?: Date;
}
export const KycReviewSchema = SchemaFactory.createForClass(KycReview);
