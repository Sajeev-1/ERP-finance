import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { COLLECTIONS } from '../../database/collections.js';

@Schema({ collection: COLLECTIONS.permissions, timestamps: true })
export class Permission {
  @Prop({ type: String, required: true, unique: true }) key: string;
  @Prop({ type: String, required: true }) module: string;
  @Prop({ type: String, required: true }) description: string;
}
export const PermissionSchema = SchemaFactory.createForClass(Permission);
