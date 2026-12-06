import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';

export const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'CHEQUE', 'ONLINE'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

@Schema({ collection: COLLECTIONS.disbursements, timestamps: true })
export class Disbursement {
  @Prop({ type: String, required: true, unique: true }) disbursementNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'Loan', required: true }) loanId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'LoanApplication', required: true }) applicationId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true }) customerId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true }) branchId: Types.ObjectId;
  @Prop({ type: Date, required: true, index: true }) date: Date;
  @Prop({ type: Number, required: true }) principalCents: number;
  @Prop({ type: Number, default: 0 }) processingFeeCents: number;
  @Prop({ type: Number, default: 0 }) documentationFeeCents: number;
  @Prop({ type: Number, required: true }) netAmountCents: number;
  @Prop({ type: String, enum: PAYMENT_METHODS, required: true }) paymentMethod: PaymentMethod;
  @Prop({ type: String, required: true }) cashAccountCode: string;
  @Prop({ type: String, default: '' }) reference: string;
  @Prop({ type: String, default: '' }) notes: string;
  @Prop({ type: Types.ObjectId, ref: 'JournalEntry', required: true }) journalEntryId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) createdBy: Types.ObjectId;
  createdAt?: Date;
}
export const DisbursementSchema = SchemaFactory.createForClass(Disbursement);
