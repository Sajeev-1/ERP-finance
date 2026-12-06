import { Prop } from '@nestjs/mongoose';
import { Types } from 'mongoose';

/**
 * Common audit / soft-delete fields for business documents. Concrete schemas
 * extend this class and use `@Schema({ timestamps: true, collection })`.
 */
export abstract class AuditedEntity {
  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  createdBy?: Types.ObjectId | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  updatedBy?: Types.ObjectId | null;

  @Prop({ type: Boolean, default: false, index: true })
  isDeleted: boolean;

  @Prop({ type: Date, default: null })
  deletedAt?: Date | null;

  @Prop({ type: Types.ObjectId, ref: 'User', default: null })
  deletedBy?: Types.ObjectId | null;

  createdAt?: Date;
  updatedAt?: Date;
}

export const NOT_DELETED = { isDeleted: { $ne: true } } as const;

export function oid(id: string | Types.ObjectId): Types.ObjectId {
  return typeof id === 'string' ? new Types.ObjectId(id) : id;
}
