import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { AuditedEntity } from '../../common/schemas/base.schema.js';
import { COLLECTIONS } from '../../database/collections.js';
import { LEAVE_STATUSES, type LeaveStatus } from '../hr.constants.js';

@Schema({ collection: COLLECTIONS.leaveRequests, timestamps: true })
export class LeaveRequest extends AuditedEntity {
  @Prop({ type: String, required: true }) requestNumber: string;
  @Prop({ type: Types.ObjectId, ref: 'Employee', required: true, index: true }) employeeId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true, index: true }) branchId: Types.ObjectId;
  /** Snapshot of the leave type at request time (settings may change later). */
  @Prop({ type: String, required: true }) leaveType: string;
  @Prop({ type: String, required: true }) leaveTypeLabel: string;
  @Prop({ type: Boolean, required: true }) paid: boolean;
  @Prop({ type: Date, required: true }) fromDate: Date;
  @Prop({ type: Date, required: true }) toDate: Date;
  @Prop({ type: Boolean, default: false }) halfDay: boolean;
  /** Working days consumed (0.5 for a half day). */
  @Prop({ type: Number, required: true }) days: number;
  @Prop({ type: String, default: '' }) reason: string;
  @Prop({ type: String, enum: LEAVE_STATUSES, default: 'PENDING', index: true }) status: LeaveStatus;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) decidedBy?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) decidedAt?: Date | null;
  @Prop({ type: String, default: '' }) decisionNote: string;
}
export type LeaveRequestDocument = HydratedDocument<LeaveRequest>;
export const LeaveRequestSchema = SchemaFactory.createForClass(LeaveRequest);
LeaveRequestSchema.index({ requestNumber: 1 }, { unique: true });
LeaveRequestSchema.index({ employeeId: 1, fromDate: 1, toDate: 1 });
