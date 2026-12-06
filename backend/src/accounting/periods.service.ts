import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { addMonthsUtc, endOfMonthUtc, fiscalYearOf, startOfMonthUtc } from '../common/utils/dates.js';
import { SettingsService } from '../settings/settings.service.js';
import { FiscalPeriod } from './schemas/fiscal-period.schema.js';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

@Injectable()
export class PeriodsService {
  constructor(
    @InjectModel(FiscalPeriod.name) private readonly model: Model<FiscalPeriod>,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  /** Returns the monthly period containing `date`, creating it (OPEN) if needed. */
  async ensure(date: Date, session?: ClientSession) {
    const startDate = startOfMonthUtc(date);
    const existing = await this.model.findOne({ startDate }).session(session ?? null).lean().exec();
    if (existing) return existing;
    const { fiscalYearStartMonth } = await this.settings.section('locale');
    await this.model
      .updateOne(
        { startDate },
        {
          $setOnInsert: {
            startDate,
            endDate: endOfMonthUtc(date),
            fiscalYear: fiscalYearOf(date, fiscalYearStartMonth).label,
            name: `${MONTHS[startDate.getUTCMonth()]} ${startDate.getUTCFullYear()}`,
            status: 'OPEN',
          },
        },
        { upsert: true, session },
      )
      .exec();
    return (await this.model.findOne({ startDate }).session(session ?? null).lean().exec())!;
  }

  async assertOpen(date: Date, session?: ClientSession) {
    const period = await this.ensure(date, session);
    if (period.status !== 'OPEN') {
      throw new BadRequestException({ message: `Accounting period ${period.name} is closed`, code: 'PERIOD_CLOSED' });
    }
    return period;
  }

  async list(fiscalYear?: string) {
    const filter = fiscalYear ? { fiscalYear } : {};
    return this.model.find(filter).sort({ startDate: -1 }).limit(fiscalYear ? 12 : 36).populate('closedBy', 'fullName').lean().exec();
  }

  /** Creates the 12 periods of the fiscal year containing `date`. */
  async generateYear(date: Date) {
    const { fiscalYearStartMonth } = await this.settings.section('locale');
    const fy = fiscalYearOf(date, fiscalYearStartMonth);
    for (let i = 0; i < 12; i++) await this.ensure(addMonthsUtc(fy.start, i));
    return this.list(fy.label);
  }

  async setStatus(id: string, status: 'OPEN' | 'CLOSED', user: AuthUser) {
    const period = await this.model.findById(new Types.ObjectId(id)).lean().exec();
    if (!period) throw new NotFoundException('Period not found');
    if (period.status === status) throw new BadRequestException(`Period is already ${status.toLowerCase()}`);
    await this.model
      .updateOne(
        { _id: period._id },
        { $set: status === 'CLOSED' ? { status, closedAt: new Date(), closedBy: new Types.ObjectId(user.id) } : { status, closedAt: null, closedBy: null } },
      )
      .exec();
    await this.audit.record({ action: `fiscal-period.${status === 'CLOSED' ? 'close' : 'reopen'}`, entity: 'fiscal-periods', entityId: id, user, metadata: { period: period.name } });
    return this.model.findById(period._id).lean().exec();
  }
}
