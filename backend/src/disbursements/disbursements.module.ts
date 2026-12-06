import { Module } from '@nestjs/common';
import { CustomersModule } from '../customers/customers.module.js';
import { DisbursementsController } from './disbursements.controller.js';
import { DisbursementsService } from './disbursements.service.js';

@Module({
  imports: [CustomersModule],
  controllers: [DisbursementsController],
  providers: [DisbursementsService],
})
export class DisbursementsModule {}
