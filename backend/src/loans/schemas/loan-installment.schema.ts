import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';

export const INSTALLMENT_STATUSES = ['PENDING', 'PARTIAL', 'PAID', 'OVERDUE'] as const;

@Schema({ collection: COLLECTIONS.loanInstallments, timestamps: true })
export class LoanInstallment {
  @Prop({ type: Types.ObjectId, ref: 'Loan', required: true }) loanId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true }) customerId: Types.ObjectId;
  @Prop({ type: Number, required: true }) installmentNo: number;
  @Prop({ type: Date, required: true }) dueDate: Date;
  @Prop({ type: Number, required: true }) principalDueCents: number;
  @Prop({ type: Number, required: true }) interestDueCents: number;
  @Prop({ type: Number, default: 0 }) penaltyChargedCents: number;
  @Prop({ type: Number, default: 0 }) principalPaidCents: number;
  @Prop({ type: Number, default: 0 }) interestPaidCents: number;
  @Prop({ type: Number, default: 0 }) penaltyPaidCents: number;
  @Prop({ type: String, enum: INSTALLMENT_STATUSES, default: 'PENDING' }) status: (typeof INSTALLMENT_STATUSES)[number];
  @Prop({ type: Date, default: null }) penaltyAccruedThrough?: Date | null;
  @Prop({ type: Date, default: null }) paidAt?: Date | null;
}
export type LoanInstallmentDocument = HydratedDocument<LoanInstallment>;
export const LoanInstallmentSchema = SchemaFactory.createForClass(LoanInstallment);
LoanInstallmentSchema.index({ loanId: 1, installmentNo: 1 }, { unique: true });
LoanInstallmentSchema.index({ status: 1, dueDate: 1 });
LoanInstallmentSchema.index({ branchId: 1, dueDate: 1 });
