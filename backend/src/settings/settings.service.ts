import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { DEFAULT_SETTINGS, type SettingsSection, type SystemSettings } from './settings.defaults.js';
import { SettingsDoc } from './schemas/settings.schema.js';

const SETTINGS_ID = 'global';
const CACHE_TTL_MS = 30_000;

@Injectable()
export class SettingsService {
  private cache: { value: SystemSettings; at: number } | null = null;

  constructor(
    @InjectModel(SettingsDoc.name) private readonly model: Model<SettingsDoc>,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<SystemSettings> {
    if (this.cache && Date.now() - this.cache.at < CACHE_TTL_MS) return this.cache.value;
    const stored = await this.model.findById(SETTINGS_ID).lean().exec();
    const merged = structuredClone(DEFAULT_SETTINGS) as unknown as Record<string, Record<string, unknown>>;
    if (stored) {
      for (const section of Object.keys(merged)) {
        const value = (stored as unknown as Record<string, unknown>)[section];
        if (value && typeof value === 'object') merged[section] = { ...merged[section], ...value };
      }
    }
    const value = merged as unknown as SystemSettings;
    this.cache = { value, at: Date.now() };
    return value;
  }

  async section<K extends SettingsSection>(key: K): Promise<SystemSettings[K]> {
    return (await this.get())[key];
  }

  /** Subset that every signed-in user may read (receipts, formatting). */
  async publicSettings(): Promise<Pick<SystemSettings, 'company' | 'locale'> & { arrearsBuckets: SystemSettings['lending']['arrearsBuckets'] }> {
    const s = await this.get();
    return { company: s.company, locale: s.locale, arrearsBuckets: s.lending.arrearsBuckets };
  }

  async update<K extends SettingsSection>(key: K, value: SystemSettings[K], user: AuthUser): Promise<SystemSettings> {
    const before = await this.section(key);
    await this.model
      .updateOne(
        { _id: SETTINGS_ID },
        { $set: { [key]: value, updatedBy: new Types.ObjectId(user.id) } },
        { upsert: true },
      )
      .exec();
    this.cache = null;
    await this.audit.record({
      action: `settings.${key}.update`,
      entity: 'settings',
      entityId: key,
      user,
      before: before as unknown as Record<string, unknown>,
      after: value as unknown as Record<string, unknown>,
    });
    return this.get();
  }

  /** Writes defaults for sections that were never stored (used by the seeder). */
  async ensureDefaults(): Promise<void> {
    const existing = await this.model.findById(SETTINGS_ID).lean().exec();
    const set: Record<string, unknown> = {};
    for (const [section, value] of Object.entries(DEFAULT_SETTINGS)) {
      const current = existing ? (existing as unknown as Record<string, unknown>)[section] : undefined;
      if (!current || Object.keys(current as object).length === 0) set[section] = value;
    }
    if (Object.keys(set).length) {
      await this.model.updateOne({ _id: SETTINGS_ID }, { $set: set }, { upsert: true }).exec();
    }
    this.cache = null;
  }

  invalidate(): void {
    this.cache = null;
  }
}
