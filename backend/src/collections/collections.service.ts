import {
  BadRequestException,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import { branchFilter, canAccessBranch } from '../common/branch-scope.js';
import {
  buildSort,
  PaginatedResult,
  skipFor,
} from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import {
  businessToday,
  parseDateOnly,
  startOfMonthUtc,
} from '../common/utils/dates.js';
import { formatLkr } from '../common/utils/money.js';
import { escapeRegex } from '../common/utils/text.js';
import { LoanEventsService } from '../loans/loan-events.service.js';
import { LoansService } from '../loans/loans.service.js';
import { Loan } from '../loans/schemas/loan.schema.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { Repayment } from '../repayments/schemas/repayment.schema.js';
import { Role } from '../roles/schemas/role.schema.js';
import { SettingsService } from '../settings/settings.service.js';
import { User } from '../users/schemas/user.schema.js';
import { evaluatePromise } from './collection.constants.js';
import type {
  AssignDto,
  CreateActionDto,
  PromiseQueryDto,
  WorklistQueryDto,
} from './dto/collection.dto.js';
import { CollectionAction } from './schemas/collection-action.schema.js';
import { TransactionService } from '../database/transaction.service.js';

@Injectable()
export class CollectionsService implements OnModuleInit {
  constructor(
    @InjectModel(CollectionAction.name)
    private readonly actions: Model<CollectionAction>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Repayment.name) private readonly repayments: Model<Repayment>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Role.name) private readonly roles: Model<Role>,
    private readonly loanService: LoansService,
    private readonly events: LoanEventsService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
    private readonly tx: TransactionService,
  ) {}

  onModuleInit(): void {
    this.events.on('repayment.posted', ({ loanId }) =>
      this.evaluatePromises(loanId, ['PENDING']),
    );
    this.events.on('repayment.reversed', ({ loanId }) =>
      this.evaluatePromises(loanId, ['PENDING', 'KEPT']),
    );
    this.events.on('arrears.completed', () => this.expirePromises());
  }

  // ── Worklist ───────────────────────────────────────────────────────────

  async worklist(query: WorklistQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = {
      ...NOT_DELETED,
      ...branchFilter(user, query.branchId),
      status: 'ACTIVE',
      dpd: { $gte: query.minDpd ?? 1 },
    };
    if (query.bucket) filter.arrearsBucket = query.bucket;
    if (query.mine) filter.collectionOfficerId = new Types.ObjectId(user.id);
    else if (query.collectionOfficerId)
      filter.collectionOfficerId = new Types.ObjectId(
        query.collectionOfficerId,
      );
    else if (query.unassigned) filter.collectionOfficerId = null;
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [
        { loanNumber: rx },
        { customerName: rx },
        { customerNumber: rx },
      ];
    }
    const [loans, total] = await Promise.all([
      this.loans
        .find(filter)
        .select(
          'loanNumber customerId customerName customerNumber branchId product.name principalCents totalOutstandingCents arrearsAmountCents penaltyOutstandingCents overdueInstallments dpd arrearsBucket nextDueDate lastPaymentDate lastPaymentAmountCents collectionOfficerId loanOfficerId',
        )
        .sort(
          buildSort(
            query.sort,
            [
              'dpd',
              'arrearsAmountCents',
              'totalOutstandingCents',
              'lastPaymentDate',
            ],
            { dpd: -1, arrearsAmountCents: -1 },
          ),
        )
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('customerId', 'mobile phone address.city')
        .populate('branchId', 'code')
        .populate('collectionOfficerId loanOfficerId', 'fullName')
        .lean()
        .exec(),
      this.loans.countDocuments(filter).exec(),
    ]);
    const ids = loans.map((l) => l._id);
    const [latest, promises] = await Promise.all([
      this.actions
        .aggregate<{
          _id: Types.ObjectId;
          type: string;
          outcome: string;
          actionDate: Date;
          nextActionDate: Date | null;
          notes: string;
        }>([
          { $match: { loanId: { $in: ids } } },
          { $sort: { createdAt: -1 } },
          {
            $group: {
              _id: '$loanId',
              type: { $first: '$type' },
              outcome: { $first: '$outcome' },
              actionDate: { $first: '$actionDate' },
              nextActionDate: { $first: '$nextActionDate' },
              notes: { $first: '$notes' },
            },
          },
        ])
        .exec(),
      this.actions
        .find({ loanId: { $in: ids }, 'promise.status': 'PENDING' })
        .select('loanId promise')
        .lean()
        .exec(),
    ]);
    const lastBy = new Map(latest.map((a) => [String(a._id), a]));
    const promiseBy = new Map(
      promises.map((p) => [String(p.loanId), p.promise]),
    );
    const items = loans.map((l) => ({
      ...l,
      lastAction: lastBy.get(String(l._id)) ?? null,
      pendingPromise: promiseBy.get(String(l._id)) ?? null,
    }));
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  async assign(dto: AssignDto, user: AuthUser) {
    const loanIds = [...new Set(dto.loanIds)].map(
      (id) => new Types.ObjectId(id),
    );
    const loans = await this.loans
      .find({ _id: { $in: loanIds }, ...NOT_DELETED })
      .select('branchId loanNumber collectionOfficerId')
      .lean()
      .exec();
    if (loans.length !== loanIds.length)
      throw new NotFoundException('One or more loans were not found');
    for (const loan of loans) {
      if (!canAccessBranch(user, loan.branchId))
        throw new BadRequestException(
          `You do not have access to loan ${loan.loanNumber}`,
        );
    }
    let officerId: Types.ObjectId | null = null;
    if (dto.officerId) {
      const officer = await this.users
        .findOne({
          _id: new Types.ObjectId(dto.officerId),
          status: 'ACTIVE',
          ...NOT_DELETED,
        })
        .lean()
        .exec();
      if (!officer)
        throw new BadRequestException(
          'Collection officer not found or inactive',
        );
      const roles = await this.roles
        .find({ _id: { $in: officer.roleIds }, ...NOT_DELETED })
        .select('code permissions')
        .lean()
        .exec();
      const perms = new Set(
        roles.flatMap((r) =>
          r.code === 'SUPER_ADMIN'
            ? ['collections.act', 'branches.all']
            : r.permissions,
        ),
      );
      if (!perms.has('collections.act'))
        throw new BadRequestException(
          `${officer.fullName} cannot work collections`,
        );
      const officerBranches = new Set([
        String(officer.branchId),
        ...(officer.allowedBranchIds ?? []).map(String),
      ]);
      const outside = loans.filter(
        (l) =>
          !perms.has('branches.all') &&
          !officerBranches.has(String(l.branchId)),
      );
      if (outside.length)
        throw new BadRequestException(
          `${officer.fullName} has no access to loan ${outside[0].loanNumber}`,
        );
      officerId = officer._id;
    }
    await this.loans
      .updateMany(
        { _id: { $in: loanIds } },
        { $set: { collectionOfficerId: officerId } },
      )
      .exec();
    await this.audit.record({
      action: 'collections.assign',
      entity: 'loans',
      entityId: loans
        .map((l) => l.loanNumber)
        .join(',')
        .slice(0, 500),
      user,
      metadata: { officerId: dto.officerId ?? null, count: loans.length },
    });
    if (officerId && String(officerId) !== user.id) {
      this.notifications.safely(
        this.notifications.notifyUsers([officerId], {
          type: 'collections.assigned',
          title: 'Loans assigned for collection',
          message: `${loans.length} loan(s) were assigned to you`,
          level: 'ACTION',
          link: '/collections?mine=true',
        }),
        'collections.assigned',
      );
    }
    return { updated: loans.length };
  }

  // ── Actions & promises ─────────────────────────────────────────────────

  async listActions(loanId: string, user: AuthUser) {
    const loan = await this.loanService.getScoped(loanId, user);
    return this.actions
      .find({ loanId: loan._id })
      .sort({ createdAt: -1 })
      .populate('createdBy', 'fullName')
      .lean()
      .exec();
  }

  async addAction(loanId: string, dto: CreateActionDto, user: AuthUser) {
    const loan = await this.loanService.getScoped(loanId, user);
    if (loan.status !== 'ACTIVE')
      throw new BadRequestException(
        'Collection actions can only be recorded on active loans',
      );
    const today = businessToday();
    // A call or visit can end in a promise as well as a dedicated promise-to-pay action.
    const promised =
      dto.type === 'PROMISE_TO_PAY' || dto.outcome === 'PROMISED';
    if (!promised && dto.promise)
      throw new BadRequestException(
        'Promise details are only recorded when the outcome is "Promised"',
      );
    let promise = null;
    if (promised) {
      if (!dto.promise)
        throw new BadRequestException(
          'A promise to pay needs an amount and a date',
        );
      const promisedDate = parseDateOnly(dto.promise.promisedDate);
      if (promisedDate < today)
        throw new BadRequestException(
          'The promised date cannot be in the past',
        );
      if (dto.promise.amountCents > loan.totalOutstandingCents)
        throw new BadRequestException(
          `The promised amount exceeds the outstanding balance of ${formatLkr(loan.totalOutstandingCents)}`,
        );
      promise = {
        amountCents: dto.promise.amountCents,
        promisedDate,
        status: 'PENDING' as const,
        paidCents: 0,
      };
    }
    const nextActionDate = dto.nextActionDate
      ? parseDateOnly(dto.nextActionDate)
      : null;
    if (nextActionDate && nextActionDate < today)
      throw new BadRequestException(
        'The next action date cannot be in the past',
      );
    // Superseding the old promise and recording the new one happen together or not at all.
    const action = await this.tx.run(async (session) => {
      if (promise) {
        await this.actions
          .updateMany(
            { loanId: loan._id, 'promise.status': 'PENDING' },
            {
              $set: {
                'promise.status': 'SUPERSEDED',
                'promise.resolvedAt': new Date(),
              },
            },
            { session },
          )
          .exec();
      }
      const [created] = await this.actions.create(
        [
          {
            loanId: loan._id,
            loanNumber: loan.loanNumber,
            customerId: loan.customerId,
            branchId: loan.branchId,
            type: dto.type,
            outcome: promised ? 'PROMISED' : dto.outcome,
            notes: dto.notes ?? '',
            actionDate: today,
            nextActionDate,
            dpdAtAction: loan.dpd,
            arrearsAtActionCents: loan.arrearsAmountCents,
            promise,
            createdBy: new Types.ObjectId(user.id),
          },
        ],
        { session },
      );
      return created;
    });
    return action.toObject();
  }

  async promises(query: PromiseQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = {
      ...branchFilter(user, query.branchId),
      promise: { $ne: null },
    };
    if (query.status) filter['promise.status'] = query.status;
    if (query.from || query.to) {
      filter['promise.promisedDate'] = {
        ...(query.from && { $gte: parseDateOnly(query.from) }),
        ...(query.to && { $lte: parseDateOnly(query.to) }),
      };
    }
    if (query.search)
      filter.loanNumber = { $regex: escapeRegex(query.search), $options: 'i' };
    const [items, total] = await Promise.all([
      this.actions
        .find(filter)
        .sort({ 'promise.promisedDate': 1 })
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('customerId', 'fullName customerNumber mobile')
        .populate('createdBy', 'fullName')
        .lean()
        .exec(),
      this.actions.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  /** Re-evaluates promises of one loan against the receipts recorded since each promise was made. */
  async evaluatePromises(
    loanId: Types.ObjectId,
    statuses: Array<'PENDING' | 'KEPT'>,
  ): Promise<void> {
    const open = await this.actions
      .find({ loanId, 'promise.status': { $in: statuses } })
      .lean()
      .exec();
    const today = businessToday();
    for (const action of open) {
      const p = action.promise!;
      const [paid] = await this.repayments
        .aggregate<{ total: number }>([
          // Receipts recorded after the promise was made, value-dated on or before the promised date
          {
            $match: {
              loanId,
              status: 'POSTED',
              createdAt: { $gte: action.createdAt },
              paymentDate: { $lte: p.promisedDate },
            },
          },
          { $group: { _id: null, total: { $sum: '$amountCents' } } },
        ])
        .exec();
      const paidCents = paid?.total ?? 0;
      const status = evaluatePromise(p, paidCents, today);
      if (status !== p.status || paidCents !== p.paidCents) {
        await this.actions
          .updateOne(
            { _id: action._id },
            {
              $set: {
                'promise.status': status,
                'promise.paidCents': paidCents,
                'promise.resolvedAt': status === 'PENDING' ? null : new Date(),
              },
            },
          )
          .exec();
        if (status === 'BROKEN') this.notifyBroken(action);
      }
    }
  }

  /** Called after the daily arrears run: pending promises whose date has passed are kept or broken. */
  async expirePromises(): Promise<void> {
    const due = await this.actions
      .distinct('loanId', {
        'promise.status': 'PENDING',
        'promise.promisedDate': { $lt: businessToday() },
      })
      .exec();
    for (const loanId of due)
      await this.evaluatePromises(loanId as Types.ObjectId, ['PENDING']);
  }

  // ── Summary ────────────────────────────────────────────────────────────

  async summary(user: AuthUser, branchId?: string) {
    const scope = branchFilter(user, branchId);
    const { arrearsBuckets } = await this.settings.section('lending');
    const monthStart = startOfMonthUtc(businessToday());
    const [buckets, promiseStats, actionsThisMonth, unassigned] =
      await Promise.all([
        this.loans
          .aggregate<{
            _id: string;
            loans: number;
            arrearsCents: number;
            outstandingCents: number;
          }>([
            {
              $match: { ...scope, status: 'ACTIVE', isDeleted: { $ne: true } },
            },
            {
              $group: {
                _id: '$arrearsBucket',
                loans: { $sum: 1 },
                arrearsCents: { $sum: '$arrearsAmountCents' },
                outstandingCents: { $sum: '$principalOutstandingCents' },
              },
            },
          ])
          .exec(),
        this.actions
          .aggregate<{ _id: string; count: number; amountCents: number }>([
            {
              $match: {
                ...scope,
                promise: { $ne: null },
                $or: [
                  { 'promise.status': 'PENDING' },
                  { 'promise.resolvedAt': { $gte: monthStart } },
                ],
              },
            },
            {
              $group: {
                _id: '$promise.status',
                count: { $sum: 1 },
                amountCents: { $sum: '$promise.amountCents' },
              },
            },
          ])
          .exec(),
        this.actions
          .countDocuments({ ...scope, actionDate: { $gte: monthStart } })
          .exec(),
        this.loans
          .countDocuments({
            ...scope,
            status: 'ACTIVE',
            dpd: { $gt: 0 },
            collectionOfficerId: null,
            isDeleted: { $ne: true },
          })
          .exec(),
      ]);
    const byBucket = new Map(buckets.map((b) => [b._id, b]));
    return {
      buckets: arrearsBuckets.map((b) => ({
        code: b.code,
        label: b.label,
        loans: byBucket.get(b.code)?.loans ?? 0,
        arrearsCents: byBucket.get(b.code)?.arrearsCents ?? 0,
        outstandingCents: byBucket.get(b.code)?.outstandingCents ?? 0,
      })),
      promises: Object.fromEntries(
        promiseStats.map((p) => [
          p._id,
          { count: p.count, amountCents: p.amountCents },
        ]),
      ),
      actionsThisMonth,
      unassignedLoansInArrears: unassigned,
    };
  }

  private notifyBroken(action: {
    _id: Types.ObjectId;
    loanId: Types.ObjectId;
    loanNumber: string;
    createdBy: Types.ObjectId;
    branchId: Types.ObjectId;
  }) {
    this.notifications.safely(
      (async () => {
        const loan = await this.loans
          .findById(action.loanId)
          .select('collectionOfficerId')
          .lean()
          .exec();
        await this.notifications.notifyUsers(
          [action.createdBy, loan?.collectionOfficerId],
          {
            type: 'collections.promise-broken',
            title: 'Promise to pay broken',
            message: `${action.loanNumber}: the promised payment was not received`,
            level: 'WARNING',
            link: `/loans/${String(action.loanId)}`,
          },
        );
      })(),
      'collections.promise-broken',
    );
  }
}
