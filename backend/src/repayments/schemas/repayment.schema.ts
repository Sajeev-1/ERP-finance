import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { PAYMENT_METHODS, type PaymentMethod } from '../../disbursements/schemas/disbursement.schema.js';

@Schema({ _id: false })
export class RepaymentAllocation {
  @Prop({ type: Types.ObjectId, ref: 'LoanInstallment', required: true }) installmentId: Types.ObjectId;
  @Prop({ type: Number, required: true }) installmentNo: number;
  @Prop({ type: Number, default: 0 }) principalCents: number;
  @Prop({ type: Number, default: 0 }) interestCents: number;
  @Prop({ type: Number, default: 0 }) penaltyCents: number;
}
export const RepaymentAllocationSchema = SchemaFactory.createForClass(RepaymentAllocation);

/** A receipt. Never deleted: corrections are made by reversal. */
@Schema({ collection: COLLECTIONS.repayments, timestamps: true })
export class Repayment {
  @Prop({ type: String, required: true, unique: true }) receiptNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'Loan', required: true, index: true }) loanId: Types.ObjectId;
  @Prop({ type: String, required: true }) loanNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true }) customerId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: Date, required: true }) paymentDate: Date;
  @Prop({ type: Number, required: true }) amountCents: number;
  @Prop({ type: Number, default: 0 }) principalCents: number;
  @Prop({ type: Number, default: 0 }) interestCents: number;
  @Prop({ type: Number, default: 0 }) penaltyCents: number;
  @Prop({ type: String, enum: PAYMENT_METHODS, required: true }) paymentMethod: PaymentMethod;
  @Prop({ type: String, required: true }) cashAccountCode: string;
  @Prop({ type: String, default: '' }) reference: string;
  @Prop({ type: String, default: '' }) notes: string;
  @Prop({ type: [RepaymentAllocationSchema], default: [] }) allocations: RepaymentAllocation[];
  @Prop({ type: Types.ObjectId, ref: 'JournalEntry', required: true }) journalEntryId: Types.ObjectId;
  @Prop({ type: String, enum: ['POSTED', 'REVERSED'], default: 'POSTED' }) status: 'POSTED' | 'REVERSED';
  @Prop({ type: Date, default: null }) reversedAt?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) reversedBy?: Types.ObjectId | null;
  @Prop({ type: String, default: '' }) reversalReason: string;
  @Prop({ type: Types.ObjectId, ref: 'JournalEntry', default: null }) reversalJournalEntryId?: Types.ObjectId | null;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) createdBy: Types.ObjectId;
  createdAt?: Date;
}
export const RepaymentSchema = SchemaFactory.createForClass(Repayment);
RepaymentSchema.index({ branchId: 1, paymentDate: -1 });
RepaymentSchema.index({ status: 1, paymentDate: -1 });
