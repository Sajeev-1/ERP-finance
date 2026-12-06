import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { COLLECTION_ACTION_TYPES, COLLECTION_OUTCOMES, PROMISE_STATUSES, type PromiseStatus } from '../collection.constants.js';

@Schema({ _id: false })
export class PromiseToPay {
  @Prop({ type: Number, required: true }) amountCents: number;
  @Prop({ type: Date, required: true }) promisedDate: Date;
  @Prop({ type: String, enum: PROMISE_STATUSES, default: 'PENDING' }) status: PromiseStatus;
  @Prop({ type: Number, default: 0 }) paidCents: number;
  @Prop({ type: Date, default: null }) resolvedAt?: Date | null;
}
export const PromiseToPaySchema = SchemaFactory.createForClass(PromiseToPay);

/** Follow-up activity on a loan in arrears (append-only history). */
@Schema({ collection: COLLECTIONS.collectionActions, timestamps: true })
export class CollectionAction {
  @Prop({ type: Types.ObjectId, ref: 'Loan', required: true }) loanId: Types.ObjectId;
  @Prop({ type: String, required: true }) loanNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'Customer', required: true }) customerId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: String, enum: COLLECTION_ACTION_TYPES, required: true }) type: string;
  @Prop({ type: String, enum: COLLECTION_OUTCOMES, required: true }) outcome: string;
  @Prop({ type: String, default: '' }) notes: string;
  @Prop({ type: Date, required: true }) actionDate: Date;
  @Prop({ type: Date, default: null }) nextActionDate?: Date | null;
  /** Snapshot of the arrears position when the action was taken. */
  @Prop({ type: Number, default: 0 }) dpdAtAction: number;
  @Prop({ type: Number, default: 0 }) arrearsAtActionCents: number;
  @Prop({ type: PromiseToPaySchema, default: null }) promise?: PromiseToPay | null;
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) createdBy: Types.ObjectId;
  createdAt?: Date;
}
export const CollectionActionSchema = SchemaFactory.createForClass(CollectionAction);
CollectionActionSchema.index({ loanId: 1, createdAt: -1 });
CollectionActionSchema.index({ 'promise.status': 1, 'promise.promisedDate': 1 });
CollectionActionSchema.index({ branchId: 1, actionDate: -1 });
