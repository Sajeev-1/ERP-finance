import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { AuditedEntity } from '../../common/schemas/base.schema.js';
import { COLLECTIONS } from '../../database/collections.js';
import { ProductSnapshot, ProductSnapshotSchema } from './product-snapshot.schema.js';

export const APPLICATION_STATUSES = [
  'DRAFT',
  'SUBMITTED',
  'UNDER_REVIEW',
  'RECOMMENDED',
  'APPROVED',
  'REJECTED',
  'RETURNED',
  'DISBURSED',
  'CANCELLED',
] as const;
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];
export const COLLATERAL_TYPES = ['VEHICLE', 'PROPERTY', 'GOLD', 'FIXED_DEPOSIT', 'MACHINERY', 'OTHER'] as const;

@Schema({ _id: false })
export class Guarantor {
  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true }) customerId: Types.ObjectId;
  @Prop({ type: String }) customerNumber: string;
  @Prop({ type: String }) name: string;
  @Prop({ type: String, default: '' }) relationship: string;
}
export const GuarantorSchema = SchemaFactory.createForClass(Guarantor);

@Schema({ _id: false })
export class Collateral {
  @Prop({ type: String, enum: COLLATERAL_TYPES, required: true }) type: string;
  @Prop({ type: String, required: true }) description: string;
  @Prop({ type: Number, default: 0 }) valueCents: number;
  @Prop({ type: String, default: '' }) reference: string;
}
export const CollateralSchema = SchemaFactory.createForClass(Collateral);

@Schema({ _id: false })
export class CreditAssessment {
  @Prop({ type: Number, default: 0 }) monthlyIncomeCents: number;
  @Prop({ type: Number, default: 0 }) monthlyExpensesCents: number;
  @Prop({ type: Number, default: 0 }) existingObligationsCents: number;
  /** (monthly installment + existing obligations) ÷ income, percent. */
  @Prop({ type: Number, default: null }) debtServiceRatio?: number | null;
  @Prop({ type: String, default: '' }) notes: string;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) assessedBy?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) assessedAt?: Date | null;
}
export const CreditAssessmentSchema = SchemaFactory.createForClass(CreditAssessment);

@Schema({ _id: false })
export class ApprovalTierRef {
  @Prop({ type: String }) name: string;
  @Prop({ type: Number, default: null }) maxAmountCents?: number | null;
  @Prop({ type: [String], default: [] }) roleCodes: string[];
}
export const ApprovalTierRefSchema = SchemaFactory.createForClass(ApprovalTierRef);

@Schema({ collection: COLLECTIONS.loanApplications, timestamps: true })
export class LoanApplication extends AuditedEntity {
  @Prop({ type: String, required: true }) applicationNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true }) branchId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true, index: true }) customerId: Types.ObjectId;
  /** Denormalized for search and registers. */
  @Prop({ type: String, required: true }) customerName: string;
  @Prop({ type: String, required: true }) customerNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'LoanProduct', required: true }) productId: Types.ObjectId;
  @Prop({ type: ProductSnapshotSchema, required: true }) product: ProductSnapshot;

  @Prop({ type: Number, required: true }) requestedAmountCents: number;
  @Prop({ type: Number, required: true }) tenure: number;
  @Prop({ type: String, required: true }) purpose: string;
  @Prop({ type: Number, default: null }) approvedAmountCents?: number | null;
  @Prop({ type: Number, default: null }) approvedTenure?: number | null;

  /** Key figures for the current amount/tenure (refreshed on every change). */
  @Prop({ type: Number, default: 0 }) installmentCents: number;
  @Prop({ type: Number, default: 0 }) totalInterestCents: number;
  @Prop({ type: Number, default: 0 }) processingFeeCents: number;
  @Prop({ type: Number, default: 0 }) documentationFeeCents: number;

  @Prop({ type: [GuarantorSchema], default: [] }) guarantors: Guarantor[];
  @Prop({ type: [CollateralSchema], default: [] }) collateral: Collateral[];
  @Prop({ type: CreditAssessmentSchema, default: null }) creditAssessment?: CreditAssessment | null;

  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) loanOfficerId: Types.ObjectId;
  @Prop({ type: String, enum: APPLICATION_STATUSES, default: 'DRAFT', index: true }) status: ApplicationStatus;
  @Prop({ type: ApprovalTierRefSchema, default: null }) approvalTier?: ApprovalTierRef | null;

  @Prop({ type: Date, default: null }) submittedAt?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) submittedBy?: Types.ObjectId | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) reviewerId?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) recommendedAt?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) recommendedBy?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) approvedAt?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) approvedBy?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) decidedAt?: Date | null;
  @Prop({ type: String, default: '' }) decisionNotes: string;
  @Prop({ type: Types.ObjectId, ref: 'Loan', default: null }) loanId?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) disbursedAt?: Date | null;
}
export type LoanApplicationDocument = HydratedDocument<LoanApplication>;
export const LoanApplicationSchema = SchemaFactory.createForClass(LoanApplication);
LoanApplicationSchema.index({ applicationNumber: 1 }, { unique: true });
LoanApplicationSchema.index({ branchId: 1, status: 1, createdAt: -1 });
