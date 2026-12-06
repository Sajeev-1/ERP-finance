import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { AuditedEntity } from '../../common/schemas/base.schema.js';
import { COLLECTIONS } from '../../database/collections.js';
import { INQUIRY_SOURCES, INQUIRY_STATUSES, INQUIRY_TYPES, type InquiryStatus } from '../inquiry.constants.js';

@Schema({ _id: true, timestamps: { createdAt: true, updatedAt: false } })
export class InquiryFollowUp {
  @Prop({ type: String, required: true }) note: string;
  @Prop({ type: String, enum: INQUIRY_STATUSES, default: null }) statusAfter?: InquiryStatus | null;
  @Prop({ type: Date, default: null }) nextFollowUpDate?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) by: Types.ObjectId;
  @Prop({ type: String, required: true }) byName: string;
  createdAt?: Date;
}
export const InquiryFollowUpSchema = SchemaFactory.createForClass(InquiryFollowUp);

@Schema({ collection: COLLECTIONS.inquiries, timestamps: true })
export class Inquiry extends AuditedEntity {
  @Prop({ type: String, required: true }) inquiryNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true }) branchId: Types.ObjectId;
  @Prop({ type: String, enum: INQUIRY_SOURCES, required: true }) source: string;
  @Prop({ type: String, enum: INQUIRY_TYPES, default: 'LOAN' }) inquiryType: string;
  @Prop({ type: String, required: true, trim: true }) name: string;
  @Prop({ type: String, required: true }) mobile: string;
  @Prop({ type: String, default: null }) email?: string | null;
  @Prop({ type: String, default: null }) nic?: string | null;
  @Prop({ type: String, default: null }) city?: string | null;
  @Prop({ type: Types.ObjectId, ref: 'LoanProduct', default: null }) productId?: Types.ObjectId | null;
  @Prop({ type: Number, default: 0 }) requestedAmountCents: number;
  @Prop({ type: Number, default: null }) requestedTenureMonths?: number | null;
  @Prop({ type: String, default: '' }) notes: string;
  @Prop({ type: String, enum: INQUIRY_STATUSES, default: 'NEW', index: true }) status: InquiryStatus;
  @Prop({ type: String, default: '' }) closeReason: string;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null, index: true }) assignedTo?: Types.ObjectId | null;
  @Prop({ type: Date, default: null, index: true }) nextFollowUpDate?: Date | null;
  @Prop({ type: [InquiryFollowUpSchema], default: [] }) followUps: InquiryFollowUp[];
  @Prop({ type: Types.ObjectId, ref: 'Customer', default: null }) customerId?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) convertedAt?: Date | null;
}
export type InquiryDocument = HydratedDocument<Inquiry>;
export const InquirySchema = SchemaFactory.createForClass(Inquiry);
InquirySchema.index({ inquiryNumber: 1 }, { unique: true });
InquirySchema.index({ branchId: 1, status: 1, createdAt: -1 });
