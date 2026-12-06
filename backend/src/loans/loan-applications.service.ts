import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { canApprove, type TierDefinition } from '../approvals/approval-tiers.js';
import { ApprovalsService } from '../approvals/approvals.service.js';
import { AuditService } from '../audit-logs/audit.service.js';
import { BranchesService } from '../branches/branches.service.js';
import { assertBranchAccess, branchFilter, hasPermission } from '../common/branch-scope.js';
import { buildSort, PaginatedResult, skipFor } from '../common/dto/pagination.dto.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { businessToday, parseDateOnly } from '../common/utils/dates.js';
import { escapeRegex } from '../common/utils/text.js';
import { CustomersService } from '../customers/customers.service.js';
import { SequenceService } from '../database/sequence.service.js';
import { DocumentsService } from '../documents/documents.service.js';
import { LoanProductsService, type LoanProductLean } from '../loan-products/loan-products.service.js';
import { NotificationsService } from '../notifications/notifications.service.js';
import { SettingsService } from '../settings/settings.service.js';
import type {
  ApproveDto,
  CalculatorDto,
  CreateLoanApplicationDto,
  LoanApplicationQueryDto,
  RecommendDto,
  UpdateLoanApplicationDto,
} from './dto/loan-application.dto.js';
import { buildSchedule, computeFees } from './engine/schedule.calculator.js';
import { PERIODS_PER_YEAR } from './engine/lending.types.js';
import { LoanApplication, type ApplicationStatus } from './schemas/loan-application.schema.js';
import type { ProductSnapshot } from './schemas/product-snapshot.schema.js';

export type ApplicationLean = LoanApplication & { _id: Types.ObjectId };
const ENTITY = 'LOAN_APPLICATION';

@Injectable()
export class LoanApplicationsService {
  constructor(
    @InjectModel(LoanApplication.name) private readonly model: Model<LoanApplication>,
    private readonly products: LoanProductsService,
    private readonly customers: CustomersService,
    private readonly approvals: ApprovalsService,
    private readonly documents: DocumentsService,
    private readonly branches: BranchesService,
    private readonly sequences: SequenceService,
    private readonly settings: SettingsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  // ── Calculator ─────────────────────────────────────────────────────────

  async calculate(dto: CalculatorDto) {
    let terms = {
      annualRatePercent: dto.annualInterestRate,
      method: dto.interestMethod,
      frequency: dto.repaymentFrequency,
      processingFee: undefined as ProductSnapshot['processingFee'] | undefined,
      documentationFee: undefined as ProductSnapshot['documentationFee'] | undefined,
    };
    if (dto.productId) {
      const p = await this.products.findById(dto.productId);
      terms = {
        annualRatePercent: dto.annualInterestRate ?? p.annualInterestRate,
        method: dto.interestMethod ?? p.interestMethod,
        frequency: dto.repaymentFrequency ?? p.repaymentFrequency,
        processingFee: p.processingFee,
        documentationFee: p.documentationFee,
      };
    }
    if (terms.annualRatePercent === undefined || !terms.method || !terms.frequency) {
      throw new BadRequestException('Provide a productId or the interest rate, method and frequency');
    }
    const disbursementDate = dto.disbursementDate ? parseDateOnly(dto.disbursementDate) : businessToday();
    try {
      const schedule = buildSchedule({
        principalCents: dto.principalCents,
        annualRatePercent: terms.annualRatePercent,
        tenure: dto.tenure,
        frequency: terms.frequency,
        method: terms.method,
        disbursementDate,
        firstDueDate: dto.firstDueDate ? parseDateOnly(dto.firstDueDate) : undefined,
      });
      return {
        ...schedule,
        fees: computeFees(dto.principalCents, terms.processingFee, terms.documentationFee),
        terms: { annualInterestRate: terms.annualRatePercent, interestMethod: terms.method, repaymentFrequency: terms.frequency },
      };
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
  }

  // ── Queries ────────────────────────────────────────────────────────────

  async list(query: LoanApplicationQueryDto, user: AuthUser) {
    const filter: Record<string, unknown> = { ...NOT_DELETED, ...branchFilter(user, query.branchId) };
    if (query.status?.length) filter.status = { $in: query.status };
    if (query.customerId) filter.customerId = new Types.ObjectId(query.customerId);
    if (query.productId) filter.productId = new Types.ObjectId(query.productId);
    if (query.loanOfficerId) filter.loanOfficerId = new Types.ObjectId(query.loanOfficerId);
    if (query.search) {
      const rx = { $regex: escapeRegex(query.search), $options: 'i' };
      filter.$or = [{ applicationNumber: rx }, { customerName: rx }, { customerNumber: rx }];
    }
    const [items, total] = await Promise.all([
      this.model
        .find(filter)
        .select('-product.glMapping -creditAssessment')
        .sort(buildSort(query.sort, ['createdAt', 'requestedAmountCents', 'submittedAt', 'applicationNumber'], { createdAt: -1 }))
        .skip(skipFor(query))
        .limit(query.limit)
        .populate('branchId', 'code name')
        .populate('loanOfficerId', 'fullName')
        .lean()
        .exec(),
      this.model.countDocuments(filter).exec(),
    ]);
    return new PaginatedResult(items, total, query.page, query.limit);
  }

  /** Applications waiting for an action this user is allowed to take. */
  async inbox(user: AuthUser) {
    const scope = { ...NOT_DELETED, ...branchFilter(user) };
    const me = new Types.ObjectId(user.id);
    const or: Record<string, unknown>[] = [];
    if (hasPermission(user, 'loans.review')) {
      or.push({ status: { $in: ['SUBMITTED', 'UNDER_REVIEW'] }, createdBy: { $ne: me } });
    }
    if (hasPermission(user, 'loans.approve')) {
      or.push({
        status: 'RECOMMENDED',
        'approvalTier.roleCodes': { $in: user.roleCodes },
        requestedAmountCents: { $lte: user.approvalLimitCents },
        createdBy: { $ne: me },
        recommendedBy: { $ne: me },
      });
    }
    if (hasPermission(user, 'loans.disburse')) or.push({ status: 'APPROVED' });
    if (hasPermission(user, 'loans.create')) or.push({ status: 'RETURNED', createdBy: me });
    if (!or.length) return [];
    return this.model
      .find({ ...scope, $or: or })
      .select('applicationNumber customerName customerNumber requestedAmountCents approvedAmountCents tenure status product.name branchId submittedAt createdAt approvalTier.name')
      .sort({ submittedAt: 1, createdAt: 1 })
      .limit(200)
      .populate('branchId', 'code')
      .lean()
      .exec();
  }

  async findById(id: string, user: AuthUser) {
    const app = await this.model
      .findOne({ _id: new Types.ObjectId(id), ...NOT_DELETED })
      .populate('branchId', 'code name')
      .populate('customerId', 'customerNumber fullName nic mobile kyc.status kyc.riskRating status monthlyIncomeCents type')
      .populate('loanOfficerId', 'fullName email')
      .populate('submittedBy recommendedBy approvedBy reviewerId createdBy', 'fullName')
      .lean()
      .exec();
    if (!app) throw new NotFoundException('Loan application not found');
    assertBranchAccess(user, (app.branchId as unknown as { _id: Types.ObjectId })._id);
    const customer = app.customerId as unknown as { nic?: string | null };
    if (customer) Object.assign(customer, this.customers.present(customer, user));
    const history = await this.approvals.history(ENTITY, app._id);
    return { ...app, history };
  }

  async getScoped(id: string | Types.ObjectId, user: AuthUser, session?: ClientSession): Promise<ApplicationLean> {
    const app = await this.model
      .findOne({ _id: new Types.ObjectId(String(id)), ...NOT_DELETED })
      .session(session ?? null)
      .lean()
      .exec();
    if (!app) throw new NotFoundException('Loan application not found');
    assertBranchAccess(user, app.branchId);
    return app as ApplicationLean;
  }

  // ── Create / edit ──────────────────────────────────────────────────────

  async create(dto: CreateLoanApplicationDto, user: AuthUser) {
    const customer = await this.customers.getScoped(dto.customerId, user);
    if (customer.status !== 'ACTIVE') throw new BadRequestException(`Customer is ${customer.status.toLowerCase()}`);
    const product = await this.activeProduct(dto.productId);
    this.assertWithinProduct(product, dto.requestedAmountCents, dto.tenure);
    const guarantors = await this.resolveGuarantors(dto.guarantors ?? [], customer._id, user);
    const branchCode = await this.branches.getCode(customer.branchId);
    const figures = this.figures(this.snapshot(product), dto.requestedAmountCents, dto.tenure);

    const app = await this.model.create({
      applicationNumber: await this.sequences.nextNumber('APP', [branchCode, businessToday().getUTCFullYear()], 5),
      branchId: customer.branchId,
      customerId: customer._id,
      customerName: customer.fullName,
      customerNumber: customer.customerNumber,
      productId: product._id,
      product: this.snapshot(product),
      requestedAmountCents: dto.requestedAmountCents,
      tenure: dto.tenure,
      purpose: dto.purpose,
      ...figures,
      guarantors,
      collateral: dto.collateral ?? [],
      loanOfficerId: new Types.ObjectId(dto.loanOfficerId ?? user.id),
      status: 'DRAFT',
      createdBy: new Types.ObjectId(user.id),
    });
    await this.audit.record({ action: 'loan-application.create', entity: 'loan-applications', entityId: String(app._id), user, branchId: app.branchId, after: app.toObject() });
    return this.findById(String(app._id), user);
  }

  async update(id: string, dto: UpdateLoanApplicationDto, user: AuthUser) {
    const app = await this.getScoped(id, user);
    if (!['DRAFT', 'RETURNED'].includes(app.status)) throw new BadRequestException('Only draft or returned applications can be edited');
    let snapshot = app.product;
    let productId = app.productId;
    if (dto.productId && dto.productId !== String(app.productId)) {
      const product = await this.activeProduct(dto.productId);
      snapshot = this.snapshot(product);
      productId = product._id;
    }
    const amount = dto.requestedAmountCents ?? app.requestedAmountCents;
    const tenure = dto.tenure ?? app.tenure;
    if (dto.productId || dto.requestedAmountCents || dto.tenure) {
      const product = await this.products.findById(productId);
      this.assertWithinProduct(product, amount, tenure);
    }
    const update: Record<string, unknown> = {
      productId,
      product: snapshot,
      requestedAmountCents: amount,
      tenure,
      ...this.figures(snapshot, amount, tenure),
      updatedBy: new Types.ObjectId(user.id),
    };
    if (dto.purpose !== undefined) update.purpose = dto.purpose;
    if (dto.collateral !== undefined) update.collateral = dto.collateral;
    if (dto.guarantors !== undefined) update.guarantors = await this.resolveGuarantors(dto.guarantors, app.customerId, user);
    if (dto.loanOfficerId) update.loanOfficerId = new Types.ObjectId(dto.loanOfficerId);
    await this.model.updateOne({ _id: app._id }, { $set: update }).exec();
    await this.audit.record({ action: 'loan-application.update', entity: 'loan-applications', entityId: id, user, branchId: app.branchId, before: app, after: update });
    return this.findById(id, user);
  }

  // ── Workflow transitions ───────────────────────────────────────────────

  async submit(id: string, comments: string | undefined, user: AuthUser) {
    const app = await this.getScoped(id, user);
    this.assertStatus(app, ['DRAFT', 'RETURNED']);
    const { requireVerifiedKycForSubmission } = await this.settings.section('lending');
    await this.customers.assertEligible(app.customerId, user, requireVerifiedKycForSubmission);
    if (app.guarantors.length < (app.product.minGuarantors ?? 0)) {
      throw new BadRequestException(`This product requires at least ${app.product.minGuarantors} guarantor(s)`);
    }
    if (app.product.requiresCollateral && !app.collateral.length) throw new BadRequestException('This product requires collateral');
    const missing = await this.missingDocuments(app);
    if (missing.length) {
      throw new BadRequestException({ message: 'Required documents are missing', code: 'DOCUMENTS_MISSING', errors: missing });
    }
    const tier = await this.approvals.tierFor(app.requestedAmountCents);
    await this.transition(app, ['DRAFT', 'RETURNED'], 'SUBMITTED', 'SUBMIT', user, comments, {
      submittedAt: new Date(),
      submittedBy: new Types.ObjectId(user.id),
      approvalTier: tier,
    });
    this.notify('loans.review', app, user, 'loan.application.submitted', 'Loan application awaiting review', 'ACTION');
    return this.findById(id, user);
  }

  async startReview(id: string, user: AuthUser) {
    const app = await this.getScoped(id, user);
    this.assertNotMaker(app, user, 'review');
    await this.transition(app, ['SUBMITTED'], 'UNDER_REVIEW', 'START_REVIEW', user, undefined, { reviewerId: new Types.ObjectId(user.id) });
    return this.findById(id, user);
  }

  async recommend(id: string, dto: RecommendDto, user: AuthUser) {
    const app = await this.getScoped(id, user);
    this.assertNotMaker(app, user, 'recommend');
    const a = dto.creditAssessment;
    const monthlyInstallment = this.monthlyEquivalent(app.installmentCents, app.product.repaymentFrequency);
    const dsr = a.monthlyIncomeCents > 0 ? Math.round(((monthlyInstallment + a.existingObligationsCents) / a.monthlyIncomeCents) * 10_000) / 100 : null;
    await this.transition(app, ['SUBMITTED', 'UNDER_REVIEW'], 'RECOMMENDED', 'RECOMMEND', user, dto.comments, {
      recommendedAt: new Date(),
      recommendedBy: new Types.ObjectId(user.id),
      reviewerId: app.reviewerId ?? new Types.ObjectId(user.id),
      creditAssessment: { ...a, notes: a.notes ?? '', debtServiceRatio: dsr, assessedBy: new Types.ObjectId(user.id), assessedAt: new Date() },
    });
    const tier = app.approvalTier ?? (await this.approvals.tierFor(app.requestedAmountCents));
    this.notify('loans.approve', app, user, 'loan.application.recommended', 'Loan application awaiting approval', 'ACTION', tier.roleCodes);
    return this.findById(id, user);
  }

  async approve(id: string, dto: ApproveDto, user: AuthUser) {
    const app = await this.getScoped(id, user);
    const workflow = await this.approvals.getWorkflow();
    const from: ApplicationStatus[] = workflow.requireRecommendation ? ['RECOMMENDED'] : ['SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED'];
    this.assertStatus(app, from);
    this.assertNotMaker(app, user, 'approve');
    if (app.recommendedBy && String(app.recommendedBy) === user.id) {
      throw new ForbiddenException({ message: 'The recommender cannot also approve the application (four-eyes rule)', code: 'MAKER_CHECKER' });
    }
    const amount = dto.approvedAmountCents ?? app.requestedAmountCents;
    const tenure = dto.approvedTenure ?? app.tenure;
    if (amount > app.requestedAmountCents) throw new BadRequestException('The approved amount cannot exceed the requested amount');
    const product = await this.products.findById(app.productId);
    this.assertWithinProduct(product, amount, tenure);
    const tier: TierDefinition = await this.approvals.tierFor(amount);
    const check = canApprove(user, tier, amount);
    if (!check.allowed) throw new ForbiddenException({ message: check.reason, code: 'APPROVAL_AUTHORITY' });

    await this.transition(app, from, 'APPROVED', 'APPROVE', user, dto.comments, {
      approvedAmountCents: amount,
      approvedTenure: tenure,
      ...this.figures(app.product, amount, tenure),
      approvedAt: new Date(),
      approvedBy: new Types.ObjectId(user.id),
      decidedAt: new Date(),
      decisionNotes: dto.comments ?? '',
      approvalTier: tier,
    });
    this.notifications.safely(
      this.notifications.notifyUsers([app.createdBy, app.loanOfficerId], {
        type: 'loan.application.approved',
        title: 'Loan application approved',
        message: `${app.applicationNumber} — ${app.customerName}`,
        level: 'SUCCESS',
        link: `/loans/applications/${id}`,
      }),
      'loan.approved',
    );
    this.notify('loans.disburse', app, user, 'loan.application.ready', 'Approved loan ready for disbursement', 'ACTION');
    return this.findById(id, user);
  }

  async reject(id: string, reason: string, user: AuthUser) {
    const app = await this.getScoped(id, user);
    if (!hasPermission(user, 'loans.review') && !hasPermission(user, 'loans.approve')) {
      throw new ForbiddenException('You cannot reject loan applications');
    }
    this.assertNotMaker(app, user, 'reject');
    await this.transition(app, ['SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED'], 'REJECTED', 'REJECT', user, reason, { decidedAt: new Date(), decisionNotes: reason });
    this.notifyCreator(app, 'loan.application.rejected', 'Loan application rejected', reason, 'WARNING');
    return this.findById(id, user);
  }

  async returnForCorrection(id: string, reason: string, user: AuthUser) {
    const app = await this.getScoped(id, user);
    if (!hasPermission(user, 'loans.review') && !hasPermission(user, 'loans.approve')) {
      throw new ForbiddenException('You cannot return loan applications');
    }
    await this.transition(app, ['SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED'], 'RETURNED', 'RETURN', user, reason, {
      recommendedBy: null,
      recommendedAt: null,
    });
    this.notifyCreator(app, 'loan.application.returned', 'Loan application returned for correction', reason, 'WARNING');
    return this.findById(id, user);
  }

  async cancel(id: string, reason: string, user: AuthUser) {
    const app = await this.getScoped(id, user);
    if (app.status === 'APPROVED' && !hasPermission(user, 'loans.approve')) {
      throw new ForbiddenException('Only an approver can cancel an approved application');
    }
    await this.transition(app, ['DRAFT', 'RETURNED', 'SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED', 'APPROVED'], 'CANCELLED', 'CANCEL', user, reason, {
      decisionNotes: reason,
    });
    return this.findById(id, user);
  }

  /** Called by the disbursement service inside its transaction. */
  async markDisbursed(app: ApplicationLean, loanId: Types.ObjectId, user: AuthUser, session: ClientSession) {
    await this.transition(app, ['APPROVED'], 'DISBURSED', 'DISBURSE', user, undefined, { loanId, disbursedAt: new Date() }, session);
  }

  // ── Helpers ────────────────────────────────────────────────────────────

  private async transition(
    app: ApplicationLean,
    from: ApplicationStatus[],
    to: ApplicationStatus,
    action: string,
    user: AuthUser,
    comments: string | undefined,
    set: Record<string, unknown>,
    session?: ClientSession,
  ): Promise<void> {
    this.assertStatus(app, from);
    const res = await this.model
      .updateOne(
        { _id: app._id, status: { $in: from } },
        { $set: { ...set, status: to, updatedBy: new Types.ObjectId(user.id) } },
        { session },
      )
      .exec();
    if (res.modifiedCount !== 1) {
      throw new ConflictException('The application was changed by someone else; reload and try again');
    }
    const amount = (set.approvedAmountCents as number | undefined) ?? app.approvedAmountCents ?? app.requestedAmountCents;
    await this.approvals.record(
      { entityType: ENTITY, entityId: app._id, branchId: app.branchId, action, fromStatus: app.status, toStatus: to, comments, amountCents: amount },
      user,
      session,
    );
    await this.audit.record(
      {
        action: `loan-application.${action.toLowerCase()}`,
        entity: 'loan-applications',
        entityId: String(app._id),
        user,
        branchId: app.branchId,
        before: { status: app.status },
        after: { status: to, comments },
      },
      session,
    );
  }

  private assertStatus(app: ApplicationLean, allowed: ApplicationStatus[]): void {
    if (!allowed.includes(app.status)) {
      throw new BadRequestException({ message: `Action not allowed while the application is ${app.status}`, code: 'INVALID_STATUS' });
    }
  }

  /** Maker-checker: the originator of an application cannot review, recommend, approve or reject it. */
  private assertNotMaker(app: ApplicationLean, user: AuthUser, verb: string): void {
    if (String(app.createdBy) === user.id || String(app.submittedBy) === user.id) {
      throw new ForbiddenException({ message: `You cannot ${verb} an application you prepared (maker-checker)`, code: 'MAKER_CHECKER' });
    }
  }

  private async activeProduct(id: string): Promise<LoanProductLean> {
    const product = await this.products.findById(id);
    if (!product.isActive) throw new BadRequestException(`Loan product ${product.code} is not active`);
    return product;
  }

  private assertWithinProduct(p: LoanProductLean, amount: number, tenure: number): void {
    if (amount < p.minAmountCents || amount > p.maxAmountCents) {
      throw new BadRequestException(`Amount must be between ${p.minAmountCents / 100} and ${p.maxAmountCents / 100} LKR for ${p.code}`);
    }
    if (tenure < p.minTenure || tenure > p.maxTenure) {
      throw new BadRequestException(`Tenure must be between ${p.minTenure} and ${p.maxTenure} installments for ${p.code}`);
    }
  }

  snapshot(p: LoanProductLean): ProductSnapshot {
    return {
      code: p.code,
      name: p.name,
      loanType: p.loanType,
      interestMethod: p.interestMethod,
      annualInterestRate: p.annualInterestRate,
      repaymentFrequency: p.repaymentFrequency,
      penaltyRatePerMonth: p.penaltyRatePerMonth,
      graceDays: p.graceDays,
      processingFee: { type: p.processingFee?.type ?? 'PERCENT', value: p.processingFee?.value ?? 0 },
      documentationFee: { type: p.documentationFee?.type ?? 'FIXED', value: p.documentationFee?.value ?? 0 },
      minGuarantors: p.minGuarantors,
      requiresCollateral: p.requiresCollateral,
      requiredDocuments: p.requiredDocuments ?? [],
      glMapping: p.glMapping ?? {},
    };
  }

  private figures(product: ProductSnapshot, amount: number, tenure: number) {
    const schedule = buildSchedule({
      principalCents: amount,
      annualRatePercent: product.annualInterestRate,
      tenure,
      frequency: product.repaymentFrequency,
      method: product.interestMethod,
      disbursementDate: businessToday(),
    });
    const fees = computeFees(amount, product.processingFee, product.documentationFee);
    if (fees.netDisbursementCents <= 0) throw new BadRequestException('Fees exceed the loan amount');
    return {
      installmentCents: schedule.installmentCents,
      totalInterestCents: schedule.totalInterestCents,
      processingFeeCents: fees.processingFeeCents,
      documentationFeeCents: fees.documentationFeeCents,
    };
  }

  private monthlyEquivalent(installmentCents: number, frequency: 'MONTHLY' | 'WEEKLY'): number {
    return Math.round((installmentCents * PERIODS_PER_YEAR[frequency]) / 12);
  }

  private async resolveGuarantors(list: Array<{ customerId: string; relationship?: string }>, applicantId: Types.ObjectId, user: AuthUser) {
    const ids = list.map((g) => g.customerId);
    if (new Set(ids).size !== ids.length) throw new BadRequestException('A guarantor is listed more than once');
    if (ids.includes(String(applicantId))) throw new BadRequestException('The applicant cannot be their own guarantor');
    const result = [];
    for (const g of list) {
      const c = await this.customers.getScoped(g.customerId, user);
      if (c.status !== 'ACTIVE') throw new BadRequestException(`Guarantor ${c.customerNumber} is ${c.status.toLowerCase()}`);
      result.push({ customerId: c._id, customerNumber: c.customerNumber, name: c.fullName, relationship: g.relationship ?? '' });
    }
    return result;
  }

  private async missingDocuments(app: ApplicationLean): Promise<string[]> {
    const required = app.product.requiredDocuments ?? [];
    if (!required.length) return [];
    const [onApplication, onCustomer] = await Promise.all([
      this.documents.categoriesFor('LOAN_APPLICATION', app._id),
      this.documents.categoriesFor('CUSTOMER', app.customerId),
    ]);
    const present = new Set([...onApplication, ...onCustomer]);
    return required.filter((c) => !present.has(c));
  }

  private notify(permission: string, app: ApplicationLean, user: AuthUser, type: string, title: string, level: 'ACTION' | 'INFO', roleCodes?: string[]) {
    this.notifications.safely(
      this.notifications.notifyByPermission(
        permission,
        app.branchId,
        { type, title, message: `${app.applicationNumber} — ${app.customerName}`, level, link: `/loans/applications/${String(app._id)}` },
        { excludeUserIds: [user.id, String(app.createdBy)], roleCodes },
      ),
      type,
    );
  }

  private notifyCreator(app: ApplicationLean, type: string, title: string, message: string, level: 'WARNING' | 'INFO') {
    this.notifications.safely(
      this.notifications.notifyUsers([app.createdBy, app.loanOfficerId], {
        type,
        title,
        message: `${app.applicationNumber}: ${message}`,
        level,
        link: `/loans/applications/${String(app._id)}`,
      }),
      type,
    );
  }
}
