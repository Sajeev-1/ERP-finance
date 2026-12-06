import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { AuditedEntity } from '../../common/schemas/base.schema.js';

export const USER_STATUSES = ['ACTIVE', 'INACTIVE'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

@Schema({ collection: COLLECTIONS.users, timestamps: true })
export class User extends AuditedEntity {
  @Prop({ type: String, required: true, lowercase: true, trim: true }) email: string;
  @Prop({ type: String, required: true, trim: true }) fullName: string;
  @Prop({ type: String, trim: true, default: null }) employeeCode?: string | null;
  @Prop({ type: String, trim: true, default: null }) phone?: string | null;
  @Prop({ type: String, trim: true, default: null }) designation?: string | null;
  /** argon2id hash — never selected unless explicitly requested. */
  @Prop({ type: String, required: true, select: false }) passwordHash: string;
  @Prop({ type: [{ type: Types.ObjectId, ref: 'Role' }], default: [] }) roleIds: Types.ObjectId[];
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true }) branchId: Types.ObjectId;
  @Prop({ type: [{ type: Types.ObjectId, ref: 'Branch' }], default: [] }) allowedBranchIds: Types.ObjectId[];
  @Prop({ type: String, enum: USER_STATUSES, default: 'ACTIVE' }) status: UserStatus;
  @Prop({ type: Boolean, default: true }) mustChangePassword: boolean;
  @Prop({ type: Number, default: 0 }) failedLoginCount: number;
  @Prop({ type: Date, default: null }) lockedUntil?: Date | null;
  @Prop({ type: Date, default: null }) lastLoginAt?: Date | null;
  @Prop({ type: Date, default: null }) passwordChangedAt?: Date | null;
}
export type UserDocument = HydratedDocument<User>;
export const UserSchema = SchemaFactory.createForClass(User);
UserSchema.index({ email: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
UserSchema.index({ employeeCode: 1 }, { unique: true, partialFilterExpression: { employeeCode: { $type: 'string' }, isDeleted: false } });
UserSchema.set('toJSON', {
  transform: (_doc, ret) => {
    const { passwordHash: _omit, ...safe } = ret as unknown as Record<string, unknown>;
    return safe;
  },
});
