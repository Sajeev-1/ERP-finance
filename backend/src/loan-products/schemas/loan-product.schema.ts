import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { AuditedEntity } from '../../common/schemas/base.schema.js';
import { COLLECTIONS } from '../../database/collections.js';
import { DOCUMENT_CATEGORIES } from '../../documents/document.constants.js';
import { FEE_TYPES, INTEREST_METHODS, REPAYMENT_FREQUENCIES, type FeeType, type InterestMethod, type RepaymentFrequency } from '../../loans/engine/lending.types.js';

export const LOAN_TYPES = ['PERSONAL', 'BUSINESS', 'MICROFINANCE', 'VEHICLE', 'GOLD', 'HOUSING', 'OTHER'] as const;

@Schema({ _id: false })
export class FeeRuleSchemaClass {
  @Prop({ type: String, enum: FEE_TYPES, default: 'PERCENT' }) type: FeeType;
  @Prop({ type: Number, default: 0, min: 0 }) value: number;
}
export const FeeRuleSchema = SchemaFactory.createForClass(FeeRuleSchemaClass);

@Schema({ _id: false })
export class ProductGlMapping {
  @Prop({ type: String, default: null }) loanPrincipal?: string | null;
  @Prop({ type: String, default: null }) interestIncome?: string | null;
  @Prop({ type: String, default: null }) penaltyIncome?: string | null;
  @Prop({ type: String, default: null }) processingFeeIncome?: string | null;
  @Prop({ type: String, default: null }) documentationFeeIncome?: string | null;
}
export const ProductGlMappingSchema = SchemaFactory.createForClass(ProductGlMapping);

@Schema({ collection: COLLECTIONS.loanProducts, timestamps: true })
export class LoanProduct extends AuditedEntity {
  @Prop({ type: String, required: true, uppercase: true, trim: true }) code: string;
  @Prop({ type: String, required: true, trim: true }) name: string;
  @Prop({ type: String, default: '' }) description: string;
  @Prop({ type: String, enum: LOAN_TYPES, default: 'PERSONAL' }) loanType: string;
  @Prop({ type: String, enum: INTEREST_METHODS, required: true }) interestMethod: InterestMethod;
  /** Nominal annual rate, percent (e.g. 26.5). */
  @Prop({ type: Number, required: true, min: 0, max: 200 }) annualInterestRate: number;
  @Prop({ type: String, enum: REPAYMENT_FREQUENCIES, default: 'MONTHLY' }) repaymentFrequency: RepaymentFrequency;
  @Prop({ type: Number, required: true, min: 1 }) minAmountCents: number;
  @Prop({ type: Number, required: true, min: 1 }) maxAmountCents: number;
  /** Tenure limits in number of installments. */
  @Prop({ type: Number, required: true, min: 1 }) minTenure: number;
  @Prop({ type: Number, required: true, min: 1 }) maxTenure: number;
  @Prop({ type: FeeRuleSchema, default: () => ({ type: 'PERCENT', value: 0 }) }) processingFee: FeeRuleSchemaClass;
  @Prop({ type: FeeRuleSchema, default: () => ({ type: 'FIXED', value: 0 }) }) documentationFee: FeeRuleSchemaClass;
  /** Default interest on overdue amounts, percent per month. */
  @Prop({ type: Number, default: 0, min: 0, max: 20 }) penaltyRatePerMonth: number;
  @Prop({ type: Number, default: 3, min: 0, max: 60 }) graceDays: number;
  @Prop({ type: Number, default: 0, min: 0, max: 5 }) minGuarantors: number;
  @Prop({ type: Boolean, default: false }) requiresCollateral: boolean;
  @Prop({ type: [String], enum: DOCUMENT_CATEGORIES, default: [] }) requiredDocuments: string[];
  @Prop({ type: ProductGlMappingSchema, default: () => ({}) }) glMapping: ProductGlMapping;
  @Prop({ type: Boolean, default: true }) isActive: boolean;
}
export type LoanProductDocument = HydratedDocument<LoanProduct>;
export const LoanProductSchema = SchemaFactory.createForClass(LoanProduct);
LoanProductSchema.index({ code: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
