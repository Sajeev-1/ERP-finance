import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { FeeRuleSchema, ProductGlMappingSchema, type FeeRuleSchemaClass, type ProductGlMapping } from '../../loan-products/schemas/loan-product.schema.js';
import type { InterestMethod, RepaymentFrequency } from '../engine/lending.types.js';

/** Immutable copy of the product terms at the time of application / disbursement. */
@Schema({ _id: false })
export class ProductSnapshot {
  @Prop({ type: String }) code: string;
  @Prop({ type: String }) name: string;
  @Prop({ type: String }) loanType: string;
  @Prop({ type: String }) interestMethod: InterestMethod;
  @Prop({ type: Number }) annualInterestRate: number;
  @Prop({ type: String }) repaymentFrequency: RepaymentFrequency;
  @Prop({ type: Number }) penaltyRatePerMonth: number;
  @Prop({ type: Number }) graceDays: number;
  @Prop({ type: FeeRuleSchema }) processingFee: FeeRuleSchemaClass;
  @Prop({ type: FeeRuleSchema }) documentationFee: FeeRuleSchemaClass;
  @Prop({ type: Number, default: 0 }) minGuarantors: number;
  @Prop({ type: Boolean, default: false }) requiresCollateral: boolean;
  @Prop({ type: [String], default: [] }) requiredDocuments: string[];
  @Prop({ type: ProductGlMappingSchema, default: () => ({}) }) glMapping: ProductGlMapping;
}
export const ProductSnapshotSchema = SchemaFactory.createForClass(ProductSnapshot);
