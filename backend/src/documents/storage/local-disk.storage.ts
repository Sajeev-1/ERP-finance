import { Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { access, mkdir, writeFile } from 'node:fs/promises';
import { isAbsolute, join, normalize, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import type { AppConfig } from '../../config/env.validation.js';
import type { StorageAdapter } from './storage.adapter.js';

/** Stores files under UPLOAD_DIR/yyyy/mm/<uuid>.<ext>, outside any web root. */
@Injectable()
export class LocalDiskStorage implements StorageAdapter {
  private readonly root: string;

  constructor(config: ConfigService) {
    const dir = config.getOrThrow<AppConfig>('app').uploads.dir;
    this.root = isAbsolute(dir) ? dir : resolve(process.cwd(), dir);
  }

  async save(buffer: Buffer, extension: string): Promise<string> {
    const now = new Date();
    const folder = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}`;
    const key = `${folder}/${randomUUID()}.${extension.replace(/[^a-z0-9]/gi, '')}`;
    await mkdir(join(this.root, folder), { recursive: true, mode: 0o750 });
    await writeFile(this.pathFor(key), buffer, { mode: 0o640, flag: 'wx' });
    return key;
  }

  async read(key: string): Promise<Readable> {
    if (!(await this.exists(key))) throw new NotFoundException('File is missing from storage');
    return createReadStream(this.pathFor(key));
  }

  async exists(key: string): Promise<boolean> {
    try {
      await access(this.pathFor(key));
      return true;
    } catch {
      return false;
    }
  }

  /** Resolves a key and guarantees it stays inside the storage root (no path traversal). */
  private pathFor(key: string): string {
    const full = normalize(join(this.root, key));
    if (!full.startsWith(this.root + sep)) throw new NotFoundException('Invalid storage key');
    return full;
  }
}
