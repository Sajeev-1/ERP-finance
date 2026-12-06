import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { AuditedEntity } from '../../common/schemas/base.schema.js';
import { COLLECTIONS } from '../../database/collections.js';
import { DEDUCTION_KINDS, EMPLOYEE_STATUSES, EMPLOYMENT_TYPES, type DeductionKind, type EmployeeStatus, type EmploymentType } from '../hr.constants.js';

@Schema({ _id: false })
export class SalaryAllowance {
  @Prop({ type: String, required: true }) name: string;
  @Prop({ type: Number, required: true, min: 0 }) amountCents: number;
  @Prop({ type: Boolean, default: false }) epfLiable: boolean;
}
const SalaryAllowanceSchema = SchemaFactory.createForClass(SalaryAllowance);

@Schema({ _id: false })
export class SalaryDeduction {
  @Prop({ type: String, required: true }) name: string;
  @Prop({ type: Number, required: true, min: 0 }) amountCents: number;
  @Prop({ type: String, enum: DEDUCTION_KINDS, default: 'OTHER' }) kind: DeductionKind;
}
const SalaryDeductionSchema = SchemaFactory.createForClass(SalaryDeduction);

@Schema({ _id: false })
export class SalaryStructure {
  @Prop({ type: Number, required: true, min: 0 }) basicCents: number;
  @Prop({ type: [SalaryAllowanceSchema], default: [] }) allowances: SalaryAllowance[];
  @Prop({ type: [SalaryDeductionSchema], default: [] }) deductions: SalaryDeduction[];
}
const SalaryStructureSchema = SchemaFactory.createForClass(SalaryStructure);

@Schema({ _id: false })
export class BankDetails {
  @Prop({ type: String, default: '' }) bankName: string;
  @Prop({ type: String, default: '' }) branchName: string;
  @Prop({ type: String, default: '' }) accountNumber: string;
  @Prop({ type: String, default: '' }) accountName: string;
}
const BankDetailsSchema = SchemaFactory.createForClass(BankDetails);

@Schema({ collection: COLLECTIONS.employees, timestamps: true })
export class Employee extends AuditedEntity {
  @Prop({ type: String, required: true }) employeeNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true }) branchId: Types.ObjectId;
  /** Optional sign-in account, for self-service leave and payslips. */
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) userId?: Types.ObjectId | null;

  @Prop({ type: String, default: null }) title?: string | null;
  @Prop({ type: String, required: true, trim: true }) fullName: string;
  @Prop({ type: String, default: null }) nameWithInitials?: string | null;
  @Prop({ type: String, default: null }) nic?: string | null;
  @Prop({ type: Date, default: null }) dateOfBirth?: Date | null;
  @Prop({ type: String, enum: ['MALE', 'FEMALE', null], default: null }) gender?: 'MALE' | 'FEMALE' | null;
  @Prop({ type: String, required: true }) mobile: string;
  @Prop({ type: String, default: null }) email?: string | null;
  @Prop({ type: String, default: '' }) address: string;

  @Prop({ type: String, default: '' }) department: string;
  @Prop({ type: String, required: true }) designation: string;
  @Prop({ type: String, enum: EMPLOYMENT_TYPES, required: true }) employmentType: EmploymentType;
  @Prop({ type: Date, required: true }) joinDate: Date;
  @Prop({ type: Date, default: null }) confirmationDate?: Date | null;
  @Prop({ type: String, enum: EMPLOYEE_STATUSES, default: 'ACTIVE', index: true }) status: EmployeeStatus;
  @Prop({ type: Date, default: null }) exitDate?: Date | null;
  @Prop({ type: String, default: '' }) exitReason: string;

  @Prop({ type: Boolean, default: true }) epfEligible: boolean;
  @Prop({ type: String, default: null }) epfNumber?: string | null;
  @Prop({ type: SalaryStructureSchema, required: true }) salary: SalaryStructure;
  @Prop({ type: BankDetailsSchema, default: () => ({}) }) bank: BankDetails;
}
export type EmployeeDocument = HydratedDocument<Employee>;
export const EmployeeSchema = SchemaFactory.createForClass(Employee);
EmployeeSchema.index({ employeeNumber: 1 }, { unique: true });
EmployeeSchema.index({ nic: 1 }, { unique: true, partialFilterExpression: { nic: { $type: 'string' }, isDeleted: false } });
EmployeeSchema.index({ userId: 1 }, { unique: true, partialFilterExpression: { userId: { $type: 'objectId' }, isDeleted: false } });
EmployeeSchema.index({ branchId: 1, status: 1, fullName: 1 });
