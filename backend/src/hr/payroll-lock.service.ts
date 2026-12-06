import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { LOCKING_PAYROLL_STATUSES } from './hr.constants.js';
import { PayrollRun } from './schemas/payroll.schema.js';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthName = (year: number, month: number) => `${MONTHS[month - 1]} ${year}`;

/** Attendance and leave are frozen for a branch-month once its payroll is posted. */
@Injectable()
export class PayrollLockService {
  constructor(@InjectModel(PayrollRun.name) private readonly runs: Model<PayrollRun>) {}

  async isLocked(branchId: Types.ObjectId | string, year: number, month: number, session?: ClientSession): Promise<boolean> {
    const run = await this.runs
      .exists({ ...NOT_DELETED, branchId: new Types.ObjectId(String(branchId)), year, month, status: { $in: LOCKING_PAYROLL_STATUSES } })
      .session(session ?? null);
    return !!run;
  }

  /** Throws if any month touched by the dates has posted payroll at the branch. */
  async assertOpen(branchId: Types.ObjectId | string, dates: Date[], what: string, session?: ClientSession): Promise<void> {
    const months = new Map<string, { year: number; month: number }>();
    for (const d of dates) months.set(`${d.getUTCFullYear()}-${d.getUTCMonth() + 1}`, { year: d.getUTCFullYear(), month: d.getUTCMonth() + 1 });
    for (const { year, month } of months.values()) {
      if (await this.isLocked(branchId, year, month, session)) {
        throw new BadRequestException({ message: `Payroll for ${monthName(year, month)} is already posted; ${what} for that month can no longer change`, code: 'PAYROLL_LOCKED' });
      }
    }
  }
}
