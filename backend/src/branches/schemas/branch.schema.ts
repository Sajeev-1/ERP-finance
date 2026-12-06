import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { AuditedEntity } from '../../common/schemas/base.schema.js';
import { Address, AddressSchema } from '../../common/schemas/address.schema.js';

@Schema({ collection: COLLECTIONS.branches, timestamps: true })
export class Branch extends AuditedEntity {
  /** Short code used in document numbers, e.g. COL, KDY. */
  @Prop({ type: String, required: true, uppercase: true, trim: true }) code: string;
  @Prop({ type: String, required: true, trim: true }) name: string;
  @Prop({ type: AddressSchema }) address?: Address;
  @Prop({ type: String, default: null }) phone?: string | null;
  @Prop({ type: String, default: null }) email?: string | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) managerId?: Types.ObjectId | null;
  @Prop({ type: Boolean, default: false }) isHeadOffice: boolean;
  @Prop({ type: Date, default: null }) openedOn?: Date | null;
  @Prop({ type: String, enum: ['ACTIVE', 'INACTIVE'], default: 'ACTIVE' }) status: 'ACTIVE' | 'INACTIVE';
}
export type BranchDocument = HydratedDocument<Branch>;
export const BranchSchema = SchemaFactory.createForClass(Branch);
BranchSchema.index({ code: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
