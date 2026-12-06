import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { ProductSnapshot, ProductSnapshotSchema } from './product-snapshot.schema.js';

export const LOAN_STATUSES = ['ACTIVE', 'CLOSED'] as const;
export type LoanStatus = (typeof LOAN_STATUSES)[number];

/**
 * Loan account. Balance and arrears fields are derived from the installments
 * (see engine/loan-state.ts) and refreshed after every money movement and by
 * the daily arrears job; they are stored for fast querying and reporting.
 */
@Schema({ collection: COLLECTIONS.loans, timestamps: true })
export class Loan {
  @Prop({ type: String, required: true }) loanNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'LoanApplication', required: true }) applicationId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true }) customerId: Types.ObjectId;
  /** Denormalized for search and registers. */
  @Prop({ type: String, required: true }) customerName: string;
  @Prop({ type: String, required: true }) customerNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'LoanProduct', required: true }) productId: Types.ObjectId;
  @Prop({ type: ProductSnapshotSchema, required: true }) product: ProductSnapshot;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) loanOfficerId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) collectionOfficerId?: Types.ObjectId | null;

  @Prop({ type: Number, required: true }) principalCents: number;
  @Prop({ type: Number, required: true }) tenure: number;
  @Prop({ type: Number, required: true }) installmentCents: number;
  @Prop({ type: Number, required: true }) totalInterestCents: number;
  @Prop({ type: Number, required: true }) totalPayableCents: number;
  @Prop({ type: Number, default: 0 }) processingFeeCents: number;
  @Prop({ type: Number, default: 0 }) documentationFeeCents: number;
  @Prop({ type: Number, required: true }) netDisbursedCents: number;
  @Prop({ type: Date, required: true }) disbursementDate: Date;
  @Prop({ type: Date, required: true }) firstDueDate: Date;
  @Prop({ type: Date, required: true }) maturityDate: Date;

  @Prop({ type: Number, default: 0 }) principalPaidCents: number;
  @Prop({ type: Number, default: 0 }) interestPaidCents: number;
  @Prop({ type: Number, default: 0 }) penaltyPaidCents: number;
  @Prop({ type: Number, default: 0 }) penaltyChargedCents: number;
  @Prop({ type: Number, default: 0 }) totalPaidCents: number;
  @Prop({ type: Number, default: 0 }) principalOutstandingCents: number;
  @Prop({ type: Number, default: 0 }) interestOutstandingCents: number;
  @Prop({ type: Number, default: 0 }) penaltyOutstandingCents: number;
  @Prop({ type: Number, default: 0 }) totalOutstandingCents: number;

  @Prop({ type: Number, default: 0 }) overdueInstallments: number;
  @Prop({ type: Number, default: 0 }) arrearsAmountCents: number;
  @Prop({ type: Number, default: 0, index: true }) dpd: number;
  @Prop({ type: String, default: 'CURRENT', index: true }) arrearsBucket: string;
  @Prop({ type: Date, default: null }) nextDueDate?: Date | null;
  @Prop({ type: Number, default: 0 }) nextDueAmountCents: number;
  @Prop({ type: Date, default: null }) lastPaymentDate?: Date | null;
  @Prop({ type: Number, default: 0 }) lastPaymentAmountCents: number;
  @Prop({ type: Date, default: null }) stateRefreshedOn?: Date | null;

  @Prop({ type: String, enum: LOAN_STATUSES, default: 'ACTIVE', index: true }) status: LoanStatus;
  @Prop({ type: Date, default: null }) closedAt?: Date | null;
  /** Incremented at the start of every money movement to serialize concurrent writers. */
  @Prop({ type: Number, default: 0 }) lockVersion: number;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) createdBy?: Types.ObjectId | null;
  @Prop({ type: Boolean, default: false }) isDeleted: boolean;
  createdAt?: Date;
}
export type LoanDocument = HydratedDocument<Loan>;
export const LoanSchema = SchemaFactory.createForClass(Loan);
LoanSchema.index({ loanNumber: 1 }, { unique: true });
LoanSchema.index({ branchId: 1, status: 1, dpd: -1 });
LoanSchema.index({ collectionOfficerId: 1, status: 1 });
