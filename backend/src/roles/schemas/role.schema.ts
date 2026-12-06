import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import type { HydratedDocument } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { AuditedEntity } from '../../common/schemas/base.schema.js';

@Schema({ collection: COLLECTIONS.roles, timestamps: true })
export class Role extends AuditedEntity {
  @Prop({ type: String, required: true, uppercase: true, trim: true }) code: string;
  @Prop({ type: String, required: true, trim: true }) name: string;
  @Prop({ type: String, default: '' }) description: string;
  @Prop({ type: [String], default: [] }) permissions: string[];
  /** System roles are seeded; they cannot be deleted or renamed. */
  @Prop({ type: Boolean, default: false }) isSystem: boolean;
  @Prop({ type: Number, default: 0, min: 0 }) approvalLimitCents: number;
  /** Permission releases already applied by the seeder (see PERMISSION_RELEASES). */
  @Prop({ type: [String], default: [] }) seededGrants: string[];
}
export type RoleDocument = HydratedDocument<Role>;
export const RoleSchema = SchemaFactory.createForClass(Role);
RoleSchema.index({ code: 1 }, { unique: true, partialFilterExpression: { isDeleted: false } });
