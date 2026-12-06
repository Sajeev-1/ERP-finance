import { Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';

export const REQUIRED_DB_NAME = 'ER-ask';

/**
 * Startup safety checks: refuses to run against any database other than
 * "ER-ask", and requires a deployment that supports transactions.
 */
@Injectable()
export class DatabaseVerifierService implements OnApplicationBootstrap {
  private readonly logger = new Logger('Database');

  constructor(@InjectConnection() private readonly connection: Connection) {}

  async onApplicationBootstrap(): Promise<void> {
    const db = this.connection.db;
    if (!db) throw new Error('MongoDB connection has no database handle');
    if (db.databaseName !== REQUIRED_DB_NAME) {
      throw new Error(
        `Refusing to start: connected to database "${db.databaseName}" but "${REQUIRED_DB_NAME}" is required`,
      );
    }
    const hello = (await db.command({ hello: 1 })) as { setName?: string; msg?: string };
    if (!hello.setName && hello.msg !== 'isdbgrid') {
      throw new Error(
        'Refusing to start: MongoDB deployment does not support transactions (replica set or sharded cluster required)',
      );
    }
    this.logger.log(
      `Connected to ${this.connection.host} / ${db.databaseName} (transactions supported)`,
    );
  }
}
