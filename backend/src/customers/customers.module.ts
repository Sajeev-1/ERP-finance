import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CustomersController } from './customers.controller.js';
import { CustomersService } from './customers.service.js';
import { CustomerInteraction, CustomerInteractionSchema } from './schemas/customer-interaction.schema.js';
import { Customer, CustomerSchema } from './schemas/customer.schema.js';
import { KycReview, KycReviewSchema } from './schemas/kyc-review.schema.js';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Customer.name, schema: CustomerSchema },
      { name: KycReview.name, schema: KycReviewSchema },
      { name: CustomerInteraction.name, schema: CustomerInteractionSchema },
    ]),
  ],
  controllers: [CustomersController],
  providers: [CustomersService],
  exports: [CustomersService, MongooseModule],
})
export class CustomersModule {}
