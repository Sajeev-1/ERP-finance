import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { INTERACTION_TYPES, type InteractionType } from '../customer.constants.js';

/** CRM timeline entry for a customer. */
@Schema({ collection: COLLECTIONS.customerInteractions, timestamps: true })
export class CustomerInteraction {
  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true }) customerId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: String, enum: INTERACTION_TYPES, required: true }) type: InteractionType;
  @Prop({ type: String, required: true }) subject: string;
  @Prop({ type: String, default: '' }) notes: string;
  @Prop({ type: Date, required: true }) occurredAt: Date;
  @Prop({ type: Date, default: null }) followUpDate?: Date | null;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) createdBy: Types.ObjectId;
  createdAt?: Date;
}
export const CustomerInteractionSchema = SchemaFactory.createForClass(CustomerInteraction);
CustomerInteractionSchema.index({ customerId: 1, occurredAt: -1 });
