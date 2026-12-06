import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';

/** Append-only audit trail. There is deliberately no update/delete API. */
@Schema({ collection: COLLECTIONS.auditLogs, timestamps: { createdAt: true, updatedAt: false } })
export class AuditLog {
  @Prop({ type: String, required: true, index: true }) action: string;
  @Prop({ type: String, default: null, index: true }) entity?: string | null;
  @Prop({ type: String, default: null, index: true }) entityId?: string | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null, index: true }) userId?: Types.ObjectId | null;
  @Prop({ type: String, default: null }) userName?: string | null;
  @Prop({ type: String, default: null }) userEmail?: string | null;
  @Prop({ type: Types.ObjectId, ref: 'Branch', default: null, index: true }) branchId?: Types.ObjectId | null;
  @Prop({ type: String, enum: ['SUCCESS', 'FAILURE'], default: 'SUCCESS' }) outcome: 'SUCCESS' | 'FAILURE';
  @Prop({ type: String, default: null }) method?: string | null;
  @Prop({ type: String, default: null }) path?: string | null;
  @Prop({ type: Number, default: null }) statusCode?: number | null;
  @Prop({ type: String, default: null }) ip?: string | null;
  @Prop({ type: String, default: null }) userAgent?: string | null;
  @Prop({ type: String, default: null }) requestId?: string | null;
  @Prop({ type: Number, default: null }) durationMs?: number | null;
  @Prop({ type: Object, default: null }) before?: Record<string, unknown> | null;
  @Prop({ type: Object, default: null }) after?: Record<string, unknown> | null;
  @Prop({ type: Object, default: null }) metadata?: Record<string, unknown> | null;
  createdAt?: Date;
}
export type AuditLogDocument = HydratedDocument<AuditLog>;
export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
AuditLogSchema.index({ createdAt: -1 });
