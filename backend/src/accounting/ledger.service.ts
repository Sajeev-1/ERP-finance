import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model, type PipelineStage } from 'mongoose';
import { assertBranchAccess } from '../common/branch-scope.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { addDaysUtc, businessToday, parseDateOnly } from '../common/utils/dates.js';
import { DEBIT_NORMAL, LEDGER_STATUSES, type AccountType } from './accounting.constants.js';
import { AccountsService } from './accounts.service.js';
import { GlAccount } from './schemas/gl-account.schema.js';
import { JournalEntry } from './schemas/journal-entry.schema.js';

interface AccountTotals {
  accountId: Types.ObjectId;
  debitCents: number;
  creditCents: number;
}

export interface BalanceRow {
  accountId: string;
  code: string;
  name: string;
  type: AccountType;
  parentCode: string | null;
  debitCents: number;
  creditCents: number;
  /** Signed in the account's normal direction (positive = normal balance). */
  balanceCents: number;
}

/** Read-only financial reports computed from posted journal lines. */
@Injectable()
export class LedgerService {
  constructor(
    @InjectModel(JournalEntry.name) private readonly journals: Model<JournalEntry>,
    @InjectModel(GlAccount.name) private readonly glAccounts: Model<GlAccount>,
    private readonly accounts: AccountsService,
  ) {}

  /** Branch restriction applied at line level (lines carry their own branch). */
  private lineBranchMatch(user: AuthUser, branchId?: string): Record<string, unknown> {
    if (branchId) {
      assertBranchAccess(user, branchId);
      return { 'lines.branchId': new Types.ObjectId(branchId) };
    }
    if (user.allBranches) return {};
    return { 'lines.branchId': { $in: user.allowedBranchIds.map((id) => new Types.ObjectId(id)) } };
  }

  private async totals(user: AuthUser, dateMatch: Record<string, unknown>, branchId?: string, extra: Record<string, unknown> = {}): Promise<AccountTotals[]> {
    const branchMatch = this.lineBranchMatch(user, branchId);
    const pipeline: PipelineStage[] = [
      { $match: { status: { $in: LEDGER_STATUSES }, isDeleted: { $ne: true }, date: dateMatch } },
      { $unwind: '$lines' },
      { $match: { ...branchMatch, ...extra } },
      { $group: { _id: '$lines.accountId', debitCents: { $sum: '$lines.debitCents' }, creditCents: { $sum: '$lines.creditCents' } } },
      { $project: { _id: 0, accountId: '$_id', debitCents: 1, creditCents: 1 } },
    ];
    return this.journals.aggregate<AccountTotals>(pipeline).exec();
  }

  private async toRows(totals: AccountTotals[]): Promise<BalanceRow[]> {
    const accounts = await this.accounts.list({ includeInactive: true });
    const byId = new Map(accounts.map((a) => [String(a._id), a]));
    return totals
      .map((t) => {
        const a = byId.get(String(t.accountId));
        if (!a) return null;
        const debitNormal = DEBIT_NORMAL.includes(a.type);
        return {
          accountId: String(a._id),
          code: a.code,
          name: a.name,
          type: a.type,
          parentCode: a.parentCode,
          debitCents: t.debitCents,
          creditCents: t.creditCents,
          balanceCents: debitNormal ? t.debitCents - t.creditCents : t.creditCents - t.debitCents,
        };
      })
      .filter((r): r is BalanceRow => r !== null)
      .sort((x, y) => x.code.localeCompare(y.code));
  }

  async trialBalance(user: AuthUser, asOfStr?: string, branchId?: string) {
    const asOf = asOfStr ? parseDateOnly(asOfStr) : businessToday();
    const rows = await this.toRows(await this.totals(user, { $lte: asOf }, branchId));
    const lines = rows.map((r) => {
      const net = r.debitCents - r.creditCents;
      return { ...r, closingDebitCents: net > 0 ? net : 0, closingCreditCents: net < 0 ? -net : 0 };
    });
    const totalDebitCents = lines.reduce((s, l) => s + l.closingDebitCents, 0);
    const totalCreditCents = lines.reduce((s, l) => s + l.closingCreditCents, 0);
    return { asOf, branchId: branchId ?? null, lines, totalDebitCents, totalCreditCents, balanced: totalDebitCents === totalCreditCents };
  }

  async generalLedger(user: AuthUser, accountId: string, fromStr: string, toStr: string, branchId?: string) {
    const from = parseDateOnly(fromStr);
    const to = parseDateOnly(toStr);
    if (to < from) throw new BadRequestException('"to" must not be before "from"');
    const account = await this.accounts.findById(accountId);
    const debitNormal = DEBIT_NORMAL.includes(account.type);
    const accountMatch = { 'lines.accountId': account._id };
    const [opening] = await this.totals(user, { $lt: from }, branchId, accountMatch);
    const openingCents = opening ? (debitNormal ? opening.debitCents - opening.creditCents : opening.creditCents - opening.debitCents) : 0;

    const branchMatch = this.lineBranchMatch(user, branchId);
    const movements = await this.journals
      .aggregate<{ _id: Types.ObjectId; jvNumber: string; date: Date; narration: string; source: string; sourceRef: unknown; line: { debitCents: number; creditCents: number; description: string; branchId: Types.ObjectId } }>([
        { $match: { status: { $in: LEDGER_STATUSES }, isDeleted: { $ne: true }, date: { $gte: from, $lte: to }, 'lines.accountId': account._id } },
        { $unwind: '$lines' },
        { $match: { ...accountMatch, ...branchMatch } },
        { $sort: { date: 1, jvNumber: 1 } },
        { $project: { jvNumber: 1, date: 1, narration: 1, source: 1, sourceRef: 1, line: '$lines' } },
      ])
      .exec();
    let running = openingCents;
    const lines = movements.map((m) => {
      running += debitNormal ? m.line.debitCents - m.line.creditCents : m.line.creditCents - m.line.debitCents;
      return {
        entryId: String(m._id),
        jvNumber: m.jvNumber,
        date: m.date,
        narration: m.line.description || m.narration,
        source: m.source,
        sourceRef: m.sourceRef,
        debitCents: m.line.debitCents,
        creditCents: m.line.creditCents,
        balanceCents: running,
      };
    });
    return {
      account: { _id: account._id, code: account.code, name: account.name, type: account.type },
      from,
      to,
      openingBalanceCents: openingCents,
      closingBalanceCents: running,
      totalDebitCents: lines.reduce((s, l) => s + l.debitCents, 0),
      totalCreditCents: lines.reduce((s, l) => s + l.creditCents, 0),
      lines,
    };
  }

  async profitAndLoss(user: AuthUser, fromStr: string, toStr: string, branchId?: string) {
    const from = parseDateOnly(fromStr);
    const to = parseDateOnly(toStr);
    const rows = await this.toRows(await this.totals(user, { $gte: from, $lte: to }, branchId));
    const income = rows.filter((r) => r.type === 'INCOME');
    const expenses = rows.filter((r) => r.type === 'EXPENSE');
    const totalIncomeCents = income.reduce((s, r) => s + r.balanceCents, 0);
    const totalExpenseCents = expenses.reduce((s, r) => s + r.balanceCents, 0);
    return { from, to, income, expenses, totalIncomeCents, totalExpenseCents, netProfitCents: totalIncomeCents - totalExpenseCents };
  }

  async balanceSheet(user: AuthUser, asOfStr?: string, branchId?: string) {
    const asOf = asOfStr ? parseDateOnly(asOfStr) : businessToday();
    const rows = await this.toRows(await this.totals(user, { $lte: asOf }, branchId));
    const pick = (type: AccountType) => rows.filter((r) => r.type === type);
    const sum = (list: BalanceRow[]) => list.reduce((s, r) => s + r.balanceCents, 0);
    const assets = pick('ASSET');
    const liabilities = pick('LIABILITY');
    const equity = pick('EQUITY');
    // No year-end closing entries yet: cumulative profit is shown as current earnings.
    const currentEarningsCents = sum(pick('INCOME')) - sum(pick('EXPENSE'));
    const totalAssetsCents = sum(assets);
    const totalLiabilitiesCents = sum(liabilities);
    const totalEquityCents = sum(equity) + currentEarningsCents;
    return {
      asOf,
      assets,
      liabilities,
      equity,
      currentEarningsCents,
      totalAssetsCents,
      totalLiabilitiesCents,
      totalEquityCents,
      balanced: totalAssetsCents === totalLiabilitiesCents + totalEquityCents,
    };
  }

  /** All entries for a date range (daybook). */
  async daybook(user: AuthUser, fromStr: string, toStr: string, branchId?: string) {
    const from = parseDateOnly(fromStr);
    const to = parseDateOnly(toStr);
    if (to < from) throw new BadRequestException('"to" must not be before "from"');
    if (to.getTime() - from.getTime() > 92 * 86_400_000) throw new BadRequestException('The daybook range is limited to 3 months');
    const filter: Record<string, unknown> = {
      status: { $in: LEDGER_STATUSES },
      isDeleted: { $ne: true },
      date: { $gte: from, $lt: addDaysUtc(to, 1) },
      ...this.lineBranchMatch(user, branchId),
    };
    const entries = await this.journals.find(filter).sort({ date: 1, jvNumber: 1 }).limit(5000).lean().exec();
    return {
      from,
      to,
      entries,
      totalDebitCents: entries.reduce((s, e) => s + e.totalDebitCents, 0),
      totalCreditCents: entries.reduce((s, e) => s + e.totalCreditCents, 0),
    };
  }

  /** Signed balance of one account code as of a date (used by dashboards and tests). */
  async accountBalance(code: string, asOf: Date, branchId?: Types.ObjectId): Promise<number> {
    const account = await this.glAccounts.findOne({ code, isDeleted: false }).lean().exec();
    if (!account) return 0;
    const match: Record<string, unknown> = { 'lines.accountId': account._id };
    if (branchId) match['lines.branchId'] = branchId;
    const [t] = await this.journals
      .aggregate<{ dr: number; cr: number }>([
        { $match: { status: { $in: LEDGER_STATUSES }, isDeleted: { $ne: true }, date: { $lte: asOf }, 'lines.accountId': account._id } },
        { $unwind: '$lines' },
        { $match: match },
        { $group: { _id: null, dr: { $sum: '$lines.debitCents' }, cr: { $sum: '$lines.creditCents' } } },
      ])
      .exec();
    if (!t) return 0;
    return DEBIT_NORMAL.includes(account.type) ? t.dr - t.cr : t.cr - t.dr;
  }
}
