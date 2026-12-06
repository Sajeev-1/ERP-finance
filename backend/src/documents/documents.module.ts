import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { MulterModule } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { AppConfig } from '../config/env.validation.js';
import { DocumentsController } from './documents.controller.js';
import { DocumentsService } from './documents.service.js';
import { StoredDocument, StoredDocumentSchema } from './schemas/document.schema.js';
import { LocalDiskStorage } from './storage/local-disk.storage.js';
import { STORAGE_ADAPTER } from './storage/storage.adapter.js';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([{ name: StoredDocument.name, schema: StoredDocumentSchema }]),
    MulterModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        storage: memoryStorage(),
        limits: { fileSize: config.getOrThrow<AppConfig>('app').uploads.maxBytes, files: 1, fields: 10 },
      }),
    }),
  ],
  controllers: [DocumentsController],
  providers: [DocumentsService, { provide: STORAGE_ADAPTER, useClass: LocalDiskStorage }],
  exports: [DocumentsService],
})
export class DocumentsModule {}
