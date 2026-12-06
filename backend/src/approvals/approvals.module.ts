import { Global, Module, type OnModuleInit } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Role, RoleSchema } from '../roles/schemas/role.schema.js';
import { SeedService } from '../seed/seed.service.js';
import { ApprovalsController } from './approvals.controller.js';
import { ApprovalsService } from './approvals.service.js';
import { ApprovalRecord, ApprovalRecordSchema } from './schemas/approval-record.schema.js';
import { ApprovalWorkflow, ApprovalWorkflowSchema } from './schemas/approval-workflow.schema.js';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: ApprovalWorkflow.name, schema: ApprovalWorkflowSchema },
      { name: ApprovalRecord.name, schema: ApprovalRecordSchema },
      { name: Role.name, schema: RoleSchema },
    ]),
  ],
  controllers: [ApprovalsController],
  providers: [ApprovalsService],
  exports: [ApprovalsService],
})
export class ApprovalsModule implements OnModuleInit {
  constructor(
    private readonly seed: SeedService,
    private readonly approvals: ApprovalsService,
  ) {}

  onModuleInit(): void {
    this.seed.register('approvalWorkflow', () => this.approvals.seedDefaults());
  }
}
