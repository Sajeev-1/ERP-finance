import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Types, type ClientSession, type Model } from 'mongoose';
import { AuditService } from '../audit-logs/audit.service.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { NOT_DELETED } from '../common/schemas/base.schema.js';
import { Role } from '../roles/schemas/role.schema.js';
import { DEFAULT_LOAN_WORKFLOW, resolveTier, validateTiers, type TierDefinition } from './approval-tiers.js';
import type { UpdateWorkflowDto } from './dto/approval.dto.js';
import { ApprovalRecord } from './schemas/approval-record.schema.js';
import { ApprovalWorkflow } from './schemas/approval-workflow.schema.js';

export interface WorkflowConfig {
  type: string;
  tiers: TierDefinition[];
  requireRecommendation: boolean;
}

@Injectable()
export class ApprovalsService {
  constructor(
    @InjectModel(ApprovalWorkflow.name) private readonly workflows: Model<ApprovalWorkflow>,
    @InjectModel(ApprovalRecord.name) private readonly records: Model<ApprovalRecord>,
    @InjectModel(Role.name) private readonly roles: Model<Role>,
    private readonly audit: AuditService,
  ) {}

  async getWorkflow(type = 'LOAN_APPLICATION'): Promise<WorkflowConfig> {
    const stored = await this.workflows.findOne({ type }).lean().exec();
    if (stored) return { type, tiers: stored.tiers, requireRecommendation: stored.requireRecommendation };
    return { ...DEFAULT_LOAN_WORKFLOW, type };
  }

  async tierFor(amountCents: number, type = 'LOAN_APPLICATION'): Promise<TierDefinition> {
    return resolveTier((await this.getWorkflow(type)).tiers, amountCents);
  }

  async updateWorkflow(type: string, dto: UpdateWorkflowDto, user: AuthUser) {
    try {
      validateTiers(dto.tiers);
    } catch (err) {
      throw new BadRequestException((err as Error).message);
    }
    const codes = [...new Set(dto.tiers.flatMap((t) => t.roleCodes))];
    const known = await this.roles.find({ code: { $in: codes }, ...NOT_DELETED }).select('code').lean().exec();
    const unknown = codes.filter((c) => !known.some((k) => k.code === c));
    if (unknown.length) throw new BadRequestException(`Unknown role codes: ${unknown.join(', ')}`);
    const before = await this.getWorkflow(type);
    const tiers = dto.tiers.map((t) => ({ name: t.name, maxAmountCents: t.maxAmountCents ?? null, roleCodes: t.roleCodes }));
    await this.workflows
      .updateOne({ type }, { $set: { tiers, requireRecommendation: dto.requireRecommendation, updatedBy: new Types.ObjectId(user.id) } }, { upsert: true })
      .exec();
    await this.audit.record({ action: 'approval-workflow.update', entity: 'approval-workflows', entityId: type, user, before, after: { tiers, requireRecommendation: dto.requireRecommendation } });
    return this.getWorkflow(type);
  }

  async record(
    entry: { entityType: string; entityId: Types.ObjectId; branchId: Types.ObjectId; action: string; fromStatus: string; toStatus: string; comments?: string; amountCents?: number | null },
    user: AuthUser,
    session?: ClientSession,
  ): Promise<void> {
    await this.records.create(
      [{ ...entry, comments: entry.comments ?? '', userId: new Types.ObjectId(user.id), userName: user.fullName, roleCodes: user.roleCodes }],
      { session },
    );
  }

  history(entityType: string, entityId: Types.ObjectId | string) {
    return this.records.find({ entityType, entityId: new Types.ObjectId(String(entityId)) }).sort({ createdAt: 1 }).lean().exec();
  }

  async seedDefaults(): Promise<{ created: boolean }> {
    const res = await this.workflows
      .updateOne({ type: DEFAULT_LOAN_WORKFLOW.type }, { $setOnInsert: DEFAULT_LOAN_WORKFLOW }, { upsert: true })
      .exec();
    return { created: res.upsertedCount > 0 };
  }
}
