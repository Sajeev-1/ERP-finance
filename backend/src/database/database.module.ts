import { Global, Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import type { AppConfig } from '../config/env.validation.js';
import { DatabaseVerifierService, REQUIRED_DB_NAME } from './database-verifier.service.js';
import { Sequence, SequenceSchema } from './sequence.schema.js';
import { SequenceService } from './sequence.service.js';
import { TransactionService } from './transaction.service.js';

@Global()
@Module({
  imports: [
    MongooseModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const app = config.getOrThrow<AppConfig>('app');
        return {
          uri: app.mongo.uri,
          // Always pass the database name explicitly — never rely on the URI path.
          dbName: REQUIRED_DB_NAME,
          // autoIndex only *creates* missing indexes; it never drops anything.
          autoIndex: true,
          autoCreate: true,
          serverSelectionTimeoutMS: 15_000,
          maxPoolSize: 20,
          appName: 'finance-erp-api',
        };
      },
    }),
    MongooseModule.forFeature([{ name: Sequence.name, schema: SequenceSchema }]),
  ],
  providers: [DatabaseVerifierService, SequenceService, TransactionService],
  exports: [SequenceService, TransactionService, MongooseModule],
})
export class DatabaseModule {}
