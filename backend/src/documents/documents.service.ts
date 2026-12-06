import { BadRequestException, Inject, Injectable, NotFoundException, PayloadTooLargeException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectConnection, InjectModel } from '@nestjs/mongoose';
import { createHash } from 'node:crypto';
import type { Readable } from 'node:stream';
import { Types, type Connection, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { assertBranchAccess } from '../common/branch-scope.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import type { AppConfig } from '../config/env.validation.js';
import { COLLECTIONS } from '../database/collections.js';
import { detectFileType, type DocumentEntityType } from './document.constants.js';
import type { UploadDocumentDto } from './dto/document.dto.js';
import { StoredDocument } from './schemas/document.schema.js';
import { STORAGE_ADAPTER, type StorageAdapter } from './storage/storage.adapter.js';

const ENTITY_COLLECTION: Record<DocumentEntityType, string> = {
  CUSTOMER: COLLECTIONS.customers,
  INQUIRY: COLLECTIONS.inquiries,
  LOAN_APPLICATION: COLLECTIONS.loanApplications,
  LOAN: COLLECTIONS.loans,
  JOURNAL_ENTRY: COLLECTIONS.journalEntries,
};

export interface UploadedFileLike {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class DocumentsService {
  private readonly maxBytes: number;

  constructor(
    @InjectModel(StoredDocument.name) private readonly model: Model<StoredDocument>,
    @InjectConnection() private readonly connection: Connection,
    @Inject(STORAGE_ADAPTER) private readonly storage: StorageAdapter,
    private readonly audit: AuditService,
    config: ConfigService,
  ) {
    this.maxBytes = config.getOrThrow<AppConfig>('app').uploads.maxBytes;
  }

  /** Confirms the owning record exists and the user may access its branch. */
  private async resolveOwner(entityType: DocumentEntityType, entityId: string, user: AuthUser): Promise<Types.ObjectId | null> {
    const owner = await this.connection
      .collection(ENTITY_COLLECTION[entityType])
      .findOne({ _id: new Types.ObjectId(entityId), isDeleted: { $ne: true } }, { projection: { branchId: 1 } });
    if (!owner) throw new NotFoundException(`${entityType.toLowerCase().replace('_', ' ')} not found`);
    const branchId = (owner.branchId as Types.ObjectId | undefined) ?? null;
    if (branchId) assertBranchAccess(user, branchId);
    return branchId;
  }

  async upload(dto: UploadDocumentDto, file: UploadedFileLike | undefined, user: AuthUser) {
    if (!file?.buffer?.length) throw new BadRequestException('A file is required');
    if (file.size > this.maxBytes) throw new PayloadTooLargeException(`File exceeds ${Math.round(this.maxBytes / 1048576)} MB`);
    const detected = detectFileType(file.buffer);
    if (!detected) throw new BadRequestException('Only PDF, JPEG, PNG and WebP files are accepted');
    const branchId = await this.resolveOwner(dto.entityType, dto.entityId, user);

    const storageKey = await this.storage.save(file.buffer, detected.ext);
    const safeName = file.originalname.replace(/[^\w.\- ()]/g, '_').slice(0, 150) || `document.${detected.ext}`;
    const doc = await this.model.create({
      entityType: dto.entityType,
      entityId: new Types.ObjectId(dto.entityId),
      branchId,
      category: dto.category,
      description: dto.description ?? '',
      originalName: safeName,
      mimeType: detected.mime,
      sizeBytes: file.size,
      storageKey,
      sha256: createHash('sha256').update(file.buffer).digest('hex'),
      createdBy: new Types.ObjectId(user.id),
    });
    const { storageKey: _hidden, ...safe } = doc.toObject();
    await this.audit.record({
      action: 'document.upload',
      entity: 'documents',
      entityId: String(doc._id),
      user,
      branchId,
      metadata: { entityType: dto.entityType, entityId: dto.entityId, category: dto.category, name: safeName },
    });
    return safe;
  }

  async list(entityType: DocumentEntityType, entityId: string, user: AuthUser) {
    await this.resolveOwner(entityType, entityId, user);
    return this.model
      .find({ entityType, entityId: new Types.ObjectId(entityId), ...NOT_DELETED })
      .populate('createdBy', 'fullName')
      .sort({ createdAt: -1 })
      .lean()
      .exec();
  }

  /** Categories already on file for an entity (used by KYC completeness checks). */
  async categoriesFor(entityType: DocumentEntityType, entityId: Types.ObjectId | string): Promise<string[]> {
    return this.model
      .distinct('category', { entityType, entityId: new Types.ObjectId(String(entityId)), ...NOT_DELETED })
      .exec() as Promise<string[]>;
  }

  async open(id: string, user: AuthUser): Promise<{ doc: StoredDocument; stream: Readable }> {
    const doc = await this.model.findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED }).select('+storageKey').lean().exec();
    if (!doc) throw new NotFoundException('Document not found');
    if (doc.branchId) assertBranchAccess(user, doc.branchId);
    const stream = await this.storage.read(doc.storageKey);
    await this.audit.record({ action: 'document.download', entity: 'documents', entityId: id, user, branchId: doc.branchId ?? null });
    return { doc, stream };
  }

  async remove(id: string, user: AuthUser) {
    const doc = await this.model.findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED }).lean().exec();
    if (!doc) throw new NotFoundException('Document not found');
    if (doc.branchId) assertBranchAccess(user, doc.branchId);
    // Soft delete only: the file is retained for audit purposes.
    await this.model
      .updateOne({ _id: doc._id }, { $set: { isDeleted: true, deletedAt: new Date(), deletedBy: new Types.ObjectId(user.id) } })
      .exec();
    await this.audit.record({ action: 'document.delete', entity: 'documents', entityId: id, user, branchId: doc.branchId ?? null, before: doc });
    return { deleted: true };
  }
}
