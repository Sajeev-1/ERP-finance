import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { AuditedEntity } from '../../common/schemas/base.schema.js';
import { COLLECTIONS } from '../../database/collections.js';
import { ADJUSTMENT_TYPES, DEDUCTION_KINDS, PAYROLL_STATUSES, type AdjustmentType, type DeductionKind, type PayrollStatus } from '../hr.constants.js';

@Schema({ _id: false })
export class PayrollTotals {
  @Prop({ type: Number, default: 0 }) employees: number;
  @Prop({ type: Number, default: 0 }) grossCents: number;
  @Prop({ type: Number, default: 0 }) epfEmployeeCents: number;
  @Prop({ type: Number, default: 0 }) epfEmployerCents: number;
  @Prop({ type: Number, default: 0 }) etfCents: number;
  @Prop({ type: Number, default: 0 }) apitCents: number;
  @Prop({ type: Number, default: 0 }) staffLoanCents: number;
  @Prop({ type: Number, default: 0 }) otherDeductionsCents: number;
  @Prop({ type: Number, default: 0 }) netCents: number;
  @Prop({ type: Number, default: 0 }) warnings: number;
}
const PayrollTotalsSchema = SchemaFactory.createForClass(PayrollTotals);

@Schema({ collection: COLLECTIONS.payrollRuns, timestamps: true })
export class PayrollRun extends AuditedEntity {
  @Prop({ type: String, required: true }) runNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true }) branchId: Types.ObjectId;
  @Prop({ type: Number, required: true }) year: number;
  /** 1–12 */
  @Prop({ type: Number, required: true }) month: number;
  @Prop({ type: String, enum: PAYROLL_STATUSES, default: 'DRAFT', index: true }) status: PayrollStatus;
  @Prop({ type: PayrollTotalsSchema, default: () => ({}) }) totals: PayrollTotals;
  @Prop({ type: Date, default: null }) calculatedAt?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) submittedBy?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) submittedAt?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) approvedBy?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) postedAt?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'JournalEntry', default: null }) journalEntryId?: Types.ObjectId | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) paidBy?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) paidOn?: Date | null;
  @Prop({ type: String, default: null }) paymentAccountCode?: string | null;
  @Prop({ type: Types.ObjectId, ref: 'JournalEntry', default: null }) paymentJournalEntryId?: Types.ObjectId | null;
  @Prop({ type: String, default: '' }) rejectionReason: string;
  @Prop({ type: String, default: '' }) notes: string;
}
export type PayrollRunDocument = HydratedDocument<PayrollRun>;
export const PayrollRunSchema = SchemaFactory.createForClass(PayrollRun);
PayrollRunSchema.index({ runNumber: 1 }, { unique: true });
// One live run per branch and month; cancelled runs are soft-deleted.
PayrollRunSchema.index({ branchId: 1, year: 1, month: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });

@Schema({ _id: false })
export class PayslipLine {
  @Prop({ type: String, required: true }) name: string;
  @Prop({ type: Number, required: true }) amountCents: number;
  @Prop({ type: Boolean, default: false }) epfLiable: boolean;
}
const PayslipLineSchema = SchemaFactory.createForClass(PayslipLine);

@Schema({ _id: false })
export class PayslipDeduction {
  @Prop({ type: String, required: true }) name: string;
  @Prop({ type: Number, required: true }) amountCents: number;
  @Prop({ type: String, enum: DEDUCTION_KINDS, default: 'OTHER' }) kind: DeductionKind;
}
const PayslipDeductionSchema = SchemaFactory.createForClass(PayslipDeduction);

@Schema({ _id: true })
export class PayslipAdjustment {
  @Prop({ type: String, required: true }) label: string;
  @Prop({ type: Number, required: true, min: 0 }) amountCents: number;
  @Prop({ type: String, enum: ADJUSTMENT_TYPES, required: true }) type: AdjustmentType;
  @Prop({ type: Boolean, default: false }) epfLiable: boolean;
}
const PayslipAdjustmentSchema = SchemaFactory.createForClass(PayslipAdjustment);

@Schema({ _id: false })
export class PayslipEmployee {
  @Prop({ type: String, required: true }) employeeNumber: string;
  @Prop({ type: String, required: true }) fullName: string;
  @Prop({ type: String, default: '' }) designation: string;
  @Prop({ type: String, default: '' }) department: string;
  @Prop({ type: String, default: null }) epfNumber?: string | null;
  @Prop({ type: String, default: '' }) bankName: string;
  @Prop({ type: String, default: '' }) bankBranch: string;
  @Prop({ type: String, default: '' }) accountNumber: string;
  @Prop({ type: String, default: '' }) accountName: string;
}
const PayslipEmployeeSchema = SchemaFactory.createForClass(PayslipEmployee);

@Schema({ collection: COLLECTIONS.payslips, timestamps: true })
export class Payslip extends AuditedEntity {
  @Prop({ type: Types.ObjectId, ref: 'PayrollRun', required: true }) runId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Employee', required: true, index: true }) employeeId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: Number, required: true }) year: number;
  @Prop({ type: Number, required: true }) month: number;
  /** Mirrors the run status so self-service can show only released payslips. */
  @Prop({ type: String, enum: PAYROLL_STATUSES, default: 'DRAFT' }) status: PayrollStatus;
  @Prop({ type: PayslipEmployeeSchema, required: true }) employee: PayslipEmployee;

  @Prop({ type: Number, required: true }) payableDays: number;
  @Prop({ type: Number, required: true }) daysInMonth: number;
  @Prop({ type: Number, default: 0 }) overtimeHours: number;
  @Prop({ type: Number, default: 0 }) noPayDays: number;
  @Prop({ type: Boolean, default: true }) epfEligible: boolean;

  @Prop({ type: Number, required: true }) basicCents: number;
  @Prop({ type: [PayslipLineSchema], default: [] }) allowances: PayslipLine[];
  @Prop({ type: Number, default: 0 }) overtimeCents: number;
  @Prop({ type: Number, default: 0 }) noPayCents: number;
  @Prop({ type: [PayslipAdjustmentSchema], default: [] }) adjustments: Array<PayslipAdjustment & { _id?: Types.ObjectId }>;
  @Prop({ type: Number, default: 0 }) earningAdjustmentsCents: number;
  @Prop({ type: Number, required: true }) grossCents: number;
  @Prop({ type: Number, default: 0 }) epfLiableCents: number;
  @Prop({ type: Number, default: 0 }) epfEmployeeCents: number;
  @Prop({ type: Number, default: 0 }) epfEmployerCents: number;
  @Prop({ type: Number, default: 0 }) etfCents: number;
  @Prop({ type: Number, default: 0 }) apitCents: number;
  @Prop({ type: [PayslipDeductionSchema], default: [] }) deductions: PayslipDeduction[];
  @Prop({ type: Number, default: 0 }) staffLoanCents: number;
  @Prop({ type: Number, default: 0 }) otherDeductionsCents: number;
  @Prop({ type: Number, default: 0 }) totalDeductionsCents: number;
  @Prop({ type: Number, required: true }) netCents: number;
  @Prop({ type: [String], default: [] }) warnings: string[];
}
export type PayslipDocument = HydratedDocument<Payslip>;
export const PayslipSchema = SchemaFactory.createForClass(Payslip);
PayslipSchema.index({ runId: 1, employeeId: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
PayslipSchema.index({ employeeId: 1, year: -1, month: -1 });
