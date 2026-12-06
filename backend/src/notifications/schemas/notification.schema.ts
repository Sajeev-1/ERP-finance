import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';

export const NOTIFICATION_LEVELS = ['INFO', 'SUCCESS', 'WARNING', 'ACTION'] as const;
export type NotificationLevel = (typeof NOTIFICATION_LEVELS)[number];

@Schema({ collection: COLLECTIONS.notifications, timestamps: true })
export class Notification {
  @Prop({ type: Types.ObjectId, ref: 'User', required: true }) userId: Types.ObjectId;
  @Prop({ type: String, required: true }) title: string;
  @Prop({ type: String, default: '' }) message: string;
  @Prop({ type: String, enum: NOTIFICATION_LEVELS, default: 'INFO' }) level: NotificationLevel;
  /** Event type, e.g. loan.application.submitted */
  @Prop({ type: String, required: true }) type: string;
  /** In-app route to open, e.g. /loans/applications/<id> */
  @Prop({ type: String, default: null }) link?: string | null;
  @Prop({ type: Date, default: null }) readAt?: Date | null;
  createdAt?: Date;
}
export type NotificationDocument = HydratedDocument<Notification>;
export const NotificationSchema = SchemaFactory.createForClass(Notification);
NotificationSchema.index({ userId: 1, readAt: 1, createdAt: -1 });
