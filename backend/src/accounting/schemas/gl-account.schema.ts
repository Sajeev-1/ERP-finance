import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { AuditedEntity } from '../../common/schemas/base.schema.js';
import { COLLECTIONS } from '../../database/collections.js';
import { ACCOUNT_TYPES, type AccountType } from '../accounting.constants.js';

@Schema({ collection: COLLECTIONS.glAccounts, timestamps: true })
export class GlAccount extends AuditedEntity {
  @Prop({ type: String, required: true, trim: true }) code: string;
  @Prop({ type: String, required: true, trim: true }) name: string;
  @Prop({ type: String, enum: ACCOUNT_TYPES, required: true }) type: AccountType;
  @Prop({ type: Types.ObjectId, ref: 'GlAccount', default: null }) parentId?: Types.ObjectId | null;
  /** Group (header) accounts aggregate children and cannot be posted to. */
  @Prop({ type: Boolean, default: false }) isGroup: boolean;
  /** Selectable as the cash/bank side of disbursements and receipts. */
  @Prop({ type: Boolean, default: false }) isCashOrBank: boolean;
  /** Seeded accounts cannot be removed. */
  @Prop({ type: Boolean, default: false }) isSystem: boolean;
  @Prop({ type: Boolean, default: true }) isActive: boolean;
  @Prop({ type: String, default: '' }) description: string;
}
export type GlAccountDocument = HydratedDocument<GlAccount>;
export const GlAccountSchema = SchemaFactory.createForClass(GlAccount);
GlAccountSchema.index({ code: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
