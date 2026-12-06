import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { Address, AddressSchema } from '../../common/schemas/address.schema.js';
import { AuditedEntity } from '../../common/schemas/base.schema.js';
import { COLLECTIONS } from '../../database/collections.js';
import {
  CUSTOMER_STATUSES,
  CUSTOMER_TYPES,
  GENDERS,
  KYC_STATUSES,
  LANGUAGES,
  MARITAL_STATUSES,
  RISK_RATINGS,
  type CustomerStatus,
  type CustomerType,
  type KycStatus,
  type RiskRating,
} from '../customer.constants.js';

@Schema({ _id: false })
export class KycInfo {
  @Prop({ type: String, enum: KYC_STATUSES, default: 'PENDING' }) status: KycStatus;
  @Prop({ type: String, enum: RISK_RATINGS, default: null }) riskRating?: RiskRating | null;
  @Prop({ type: Boolean, default: false }) isPep: boolean;
  @Prop({ type: Date, default: null }) submittedAt?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) submittedBy?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) reviewedAt?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) reviewedBy?: Types.ObjectId | null;
  @Prop({ type: String, default: '' }) remarks: string;
}
export const KycInfoSchema = SchemaFactory.createForClass(KycInfo);

@Schema({ _id: false })
export class ContactPerson {
  @Prop({ type: String }) name: string;
  @Prop({ type: String }) designation?: string;
  @Prop({ type: String }) mobile?: string;
  @Prop({ type: String }) email?: string;
}
export const ContactPersonSchema = SchemaFactory.createForClass(ContactPerson);

@Schema({ collection: COLLECTIONS.customers, timestamps: true })
export class Customer extends AuditedEntity {
  @Prop({ type: String, required: true }) customerNumber: string;
  @Prop({ type: String, enum: CUSTOMER_TYPES, required: true }) type: CustomerType;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true }) branchId: Types.ObjectId;

  /** Individual: full legal name. Corporate: registered company name. */
  @Prop({ type: String, required: true, trim: true }) fullName: string;
  @Prop({ type: String, trim: true, default: null }) nameWithInitials?: string | null;
  @Prop({ type: String, default: null }) title?: string | null;

  // Individual
  @Prop({ type: String, uppercase: true, trim: true, default: null }) nic?: string | null;
  @Prop({ type: Date, default: null }) dateOfBirth?: Date | null;
  @Prop({ type: String, enum: GENDERS, default: null }) gender?: string | null;
  @Prop({ type: String, enum: MARITAL_STATUSES, default: null }) maritalStatus?: string | null;
  @Prop({ type: String, default: 'Sri Lankan' }) nationality: string;
  @Prop({ type: String, default: null }) occupation?: string | null;
  @Prop({ type: String, default: null }) employer?: string | null;
  @Prop({ type: Number, default: 0, min: 0 }) monthlyIncomeCents: number;

  // Corporate
  @Prop({ type: String, uppercase: true, trim: true, default: null }) businessRegNo?: string | null;
  @Prop({ type: Date, default: null }) dateOfIncorporation?: Date | null;
  @Prop({ type: String, default: null }) natureOfBusiness?: string | null;
  @Prop({ type: ContactPersonSchema, default: null }) contactPerson?: ContactPerson | null;

  // Contact
  @Prop({ type: String, required: true }) mobile: string;
  @Prop({ type: String, default: null }) phone?: string | null;
  @Prop({ type: String, lowercase: true, trim: true, default: null }) email?: string | null;
  @Prop({ type: AddressSchema, required: true }) address: Address;
  @Prop({ type: String, enum: LANGUAGES, default: 'SINHALA' }) preferredLanguage: string;

  @Prop({ type: KycInfoSchema, default: () => ({}) }) kyc: KycInfo;
  @Prop({ type: String, enum: CUSTOMER_STATUSES, default: 'ACTIVE' }) status: CustomerStatus;
  @Prop({ type: String, default: '' }) statusReason: string;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) relationshipOfficerId?: Types.ObjectId | null;
  @Prop({ type: Types.ObjectId, ref: 'Inquiry', default: null }) sourceInquiryId?: Types.ObjectId | null;
  @Prop({ type: Boolean, default: false }) isDemo?: boolean;
}
export type CustomerDocument = HydratedDocument<Customer>;
export const CustomerSchema = SchemaFactory.createForClass(Customer);
CustomerSchema.index({ customerNumber: 1 }, { unique: true });
CustomerSchema.index({ nic: 1 }, { unique: true, partialFilterExpression: { nic: { $type: 'string' }, isDeleted: false } });
CustomerSchema.index(
  { businessRegNo: 1 },
  { unique: true, partialFilterExpression: { businessRegNo: { $type: 'string' }, isDeleted: false } },
);
CustomerSchema.index({ mobile: 1 });
CustomerSchema.index({ fullName: 'text', nameWithInitials: 'text' });
CustomerSchema.index({ branchId: 1, 'kyc.status': 1, createdAt: -1 });
