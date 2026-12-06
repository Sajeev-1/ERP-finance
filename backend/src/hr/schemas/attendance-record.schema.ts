import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { ATTENDANCE_STATUSES, type AttendanceStatus } from '../hr.constants.js';

/** One employee-day. Days without a record count as present; leave comes from approved requests. */
@Schema({ collection: COLLECTIONS.attendanceRecords, timestamps: true })
export class AttendanceRecord {
  @Prop({ type: Types.ObjectId, ref: 'Employee', required: true }) employeeId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: Date, required: true }) date: Date;
  @Prop({ type: String, enum: ATTENDANCE_STATUSES, required: true }) status: AttendanceStatus;
  /** HH:mm, business time zone. */
  @Prop({ type: String, default: null }) checkIn?: string | null;
  @Prop({ type: String, default: null }) checkOut?: string | null;
  @Prop({ type: Number, default: 0, min: 0 }) overtimeHours: number;
  @Prop({ type: String, default: '' }) remarks: string;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) markedBy?: Types.ObjectId | null;
  createdAt?: Date;
  updatedAt?: Date;
}
export type AttendanceRecordDocument = HydratedDocument<AttendanceRecord>;
export const AttendanceRecordSchema = SchemaFactory.createForClass(AttendanceRecord);
AttendanceRecordSchema.index({ employeeId: 1, date: 1 }, { unique: true });
AttendanceRecordSchema.index({ branchId: 1, date: 1 });
