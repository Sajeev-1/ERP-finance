import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Types, type HydratedDocument } from 'mongoose';
import { AuditedEntity } from '../../common/schemas/base.schema.js';
import { COLLECTIONS } from '../../database/collections.js';
import { DOCUMENT_CATEGORIES, DOCUMENT_ENTITY_TYPES, type DocumentCategory, type DocumentEntityType } from '../document.constants.js';

@Schema({ collection: COLLECTIONS.documents, timestamps: true })
export class StoredDocument extends AuditedEntity {
  @Prop({ type: String, enum: DOCUMENT_ENTITY_TYPES, required: true }) entityType: DocumentEntityType;
  @Prop({ type: Types.ObjectId, required: true }) entityId: Types.ObjectId;
  @Prop({ type: Types.ObjectId, ref: 'Branch', default: null, index: true }) branchId?: Types.ObjectId | null;
  @Prop({ type: String, enum: DOCUMENT_CATEGORIES, required: true }) category: DocumentCategory;
  @Prop({ type: String, default: '' }) description: string;
  @Prop({ type: String, required: true }) originalName: string;
  @Prop({ type: String, required: true }) mimeType: string;
  @Prop({ type: Number, required: true }) sizeBytes: number;
  /** Storage-relative key (never a user-controlled path). */
  @Prop({ type: String, required: true, select: false }) storageKey: string;
  @Prop({ type: String, required: true }) sha256: string;
}
export type StoredDocumentDocument = HydratedDocument<StoredDocument>;
export const StoredDocumentSchema = SchemaFactory.createForClass(StoredDocument);
StoredDocumentSchema.index({ entityType: 1, entityId: 1, isDeleted: 1 });
