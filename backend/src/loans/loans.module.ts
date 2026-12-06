import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CustomersModule } from '../customers/customers.module.js';
import { Disbursement, DisbursementSchema } from '../disbursements/schemas/disbursement.schema.js';
import { Repayment, RepaymentSchema } from '../repayments/schemas/repayment.schema.js';
import { ArrearsJobService } from './arrears-job.service.js';
import { LoanApplicationsController } from './loan-applications.controller.js';
import { LoanApplicationsService } from './loan-applications.service.js';
import { LoanEventsService } from './loan-events.service.js';
import { LoanStateService } from './loan-state.service.js';
import { LoansController } from './loans.controller.js';
import { LoansService } from './loans.service.js';
import { LoanApplication, LoanApplicationSchema } from './schemas/loan-application.schema.js';
import { LoanInstallment, LoanInstallmentSchema } from './schemas/loan-installment.schema.js';
import { Loan, LoanSchema } from './schemas/loan.schema.js';

/** Lending core: applications, loan accounts, schedules and loan state. */
@Global()
@Module({
  imports: [
    CustomersModule,
    MongooseModule.forFeature([
      { name: LoanApplication.name, schema: LoanApplicationSchema },
      { name: Loan.name, schema: LoanSchema },
      { name: LoanInstallment.name, schema: LoanInstallmentSchema },
      { name: Disbursement.name, schema: DisbursementSchema },
      { name: Repayment.name, schema: RepaymentSchema },
    ]),
  ],
  controllers: [LoanApplicationsController, LoansController],
  providers: [LoanApplicationsService, LoansService, LoanStateService, LoanEventsService, ArrearsJobService],
  exports: [MongooseModule, LoanApplicationsService, LoansService, LoanStateService, LoanEventsService],
})
export class LoansModule {}
