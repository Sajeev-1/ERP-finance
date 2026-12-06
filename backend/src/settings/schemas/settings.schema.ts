import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';

/** Single settings document (_id = "global"); sections are merged over code defaults. */
@Schema({ collection: COLLECTIONS.settings, timestamps: true, minimize: false })
export class SettingsDoc {
  @Prop({ type: String }) _id: string;
  @Prop({ type: Object, default: {} }) company: Record<string, unknown>;
  @Prop({ type: Object, default: {} }) locale: Record<string, unknown>;
  @Prop({ type: Object, default: {} }) lending: Record<string, unknown>;
  @Prop({ type: Object, default: {} }) kyc: Record<string, unknown>;
  @Prop({ type: Object, default: {} }) glMapping: Record<string, unknown>;
  @Prop({ type: Object, default: {} }) security: Record<string, unknown>;
  @Prop({ type: Object, default: {} }) hr: Record<string, unknown>;
  @Prop({ type: Object, default: {} }) payroll: Record<string, unknown>;
  @Prop({ type: Types.ObjectId, default: null }) updatedBy?: Types.ObjectId | null;
}
export const SettingsSchema = SchemaFactory.createForClass(SettingsDoc);
