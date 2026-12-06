import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { COLLECTIONS } from '../../database/collections.js';
import { ACCOUNT_TYPES, JOURNAL_SOURCES, JOURNAL_STATUSES, type AccountType, type JournalSource, type JournalStatus } from '../accounting.constants.js';

@Schema({ _id: false })
export class JournalLine {
  @Prop({ type: Types.ObjectId, ref: 'GlAccount', required: true }) accountId: Types.ObjectId;
  @Prop({ type: String, required: true }) accountCode: string;
  @Prop({ type: String, required: true }) accountName: string;
  @Prop({ type: String, enum: ACCOUNT_TYPES, required: true }) accountType: AccountType;
  @Prop({ type: Number, default: 0, min: 0 }) debitCents: number;
  @Prop({ type: Number, default: 0, min: 0 }) creditCents: number;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: String, default: '' }) description: string;
}
export const JournalLineSchema = SchemaFactory.createForClass(JournalLine);

@Schema({ _id: false })
export class SourceRef {
  @Prop({ type: String }) type: string;
  @Prop({ type: Types.ObjectId }) id: Types.ObjectId;
  @Prop({ type: String }) number: string;
}
export const SourceRefSchema = SchemaFactory.createForClass(SourceRef);

@Schema({ collection: COLLECTIONS.journalEntries, timestamps: true })
export class JournalEntry {
  /** Assigned when the entry is posted (drafts carry a provisional DRAFT- number). */
  @Prop({ type: String, required: true }) jvNumber: string;
  @Prop({ type: Date, required: true }) date: Date;
  @Prop({ type: Types.ObjectId, ref: 'Branch', required: true }) branchId: Types.ObjectId;
  @Prop({ type: String, enum: JOURNAL_SOURCES, required: true }) source: JournalSource;
  @Prop({ type: SourceRefSchema, default: null }) sourceRef?: SourceRef | null;
  @Prop({ type: String, required: true }) narration: string;
  @Prop({ type: [JournalLineSchema], required: true }) lines: JournalLine[];
  @Prop({ type: Number, required: true }) totalDebitCents: number;
  @Prop({ type: Number, required: true }) totalCreditCents: number;
  @Prop({ type: String, enum: JOURNAL_STATUSES, required: true }) status: JournalStatus;
  @Prop({ type: Types.ObjectId, ref: 'FiscalPeriod', default: null }) fiscalPeriodId?: Types.ObjectId | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) createdBy?: Types.ObjectId | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) submittedBy?: Types.ObjectId | null;
  @Prop({ type: Types.ObjectId, ref: 'User', default: null }) approvedBy?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) postedAt?: Date | null;
  @Prop({ type: String, default: '' }) rejectionReason: string;
  @Prop({ type: Types.ObjectId, ref: 'JournalEntry', default: null }) reversalOfId?: Types.ObjectId | null;
  @Prop({ type: Types.ObjectId, ref: 'JournalEntry', default: null }) reversedById?: Types.ObjectId | null;
  @Prop({ type: Date, default: null }) reversedAt?: Date | null;
  @Prop({ type: Boolean, default: false }) isDeleted: boolean;
  createdAt?: Date;
}
export type JournalEntryDocument = HydratedDocument<JournalEntry>;
export const JournalEntrySchema = SchemaFactory.createForClass(JournalEntry);
JournalEntrySchema.index({ jvNumber: 1 }, { unique: true });
JournalEntrySchema.index({ status: 1, date: 1 });
JournalEntrySchema.index({ 'lines.accountId': 1, date: 1 });
JournalEntrySchema.index({ 'lines.branchId': 1, date: 1 });
JournalEntrySchema.index({ 'sourceRef.type': 1, 'sourceRef.id': 1 });
