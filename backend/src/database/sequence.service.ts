import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { ClientSession, Model } from 'mongoose';
import { Sequence } from './sequence.schema.js';

/** Gap-free-ish document numbers (gaps only on aborted transactions). */
@Injectable()
export class SequenceService {
  constructor(@InjectModel(Sequence.name) private readonly model: Model<Sequence>) {}

  async next(key: string, session?: ClientSession): Promise<number> {
    const doc = await this.model
      .findOneAndUpdate(
        { _id: key },
        { $inc: { value: 1 } },
        { upsert: true, returnDocument: 'after', session, lean: true },
      )
      .exec();
    return doc!.value;
  }

  /** e.g. format('LN', 'COL', 2026, 5, 5) → LN-COL-2026-00005 */
  async nextNumber(
    prefix: string,
    parts: Array<string | number>,
    width: number,
    session?: ClientSession,
  ): Promise<string> {
    const key = [prefix, ...parts].join('-');
    const value = await this.next(key, session);
    return `${key}-${String(value).padStart(width, '0')}`;
  }
}
