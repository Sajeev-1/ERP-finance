import type { Readable } from 'node:stream';

/** Pluggable file storage (local disk now; S3-compatible storage later). */
export interface StorageAdapter {
  save(buffer: Buffer, extension: string): Promise<string>;
  read(key: string): Promise<Readable>;
  exists(key: string): Promise<boolean>;
}

export const STORAGE_ADAPTER = Symbol('STORAGE_ADAPTER');
