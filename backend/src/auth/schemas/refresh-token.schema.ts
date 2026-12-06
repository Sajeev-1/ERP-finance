import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';

/** Refresh tokens are opaque; only their SHA-256 hash is stored. */
@Schema({ collection: COLLECTIONS.refreshTokens, timestamps: true })
export class RefreshToken {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true, index: true }) userId: Types.ObjectId;
  /** All tokens issued from one login share a family; reuse revokes the whole family. */
  @Prop({ type: String, required: true, index: true }) familyId: string;
  @Prop({ type: String, required: true, unique: true }) tokenHash: string;
  @Prop({ type: Date, required: true }) expiresAt: Date;
  @Prop({ type: Date, default: null }) usedAt?: Date | null;
  @Prop({ type: Date, default: null }) revokedAt?: Date | null;
  @Prop({ type: String, default: null }) revokedReason?: string | null;
  @Prop({ type: String, default: null }) ip?: string | null;
  @Prop({ type: String, default: null }) userAgent?: string | null;
}
export type RefreshTokenDocument = HydratedDocument<RefreshToken>;
export const RefreshTokenSchema = SchemaFactory.createForClass(RefreshToken);
// Expired tokens are purged 1 day after expiry (this collection is owned by the ERP).
RefreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 86_400 });
