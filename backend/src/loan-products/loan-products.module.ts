import { Global, Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { LoanProductsController } from './loan-products.controller.js';
import { LoanProductsService } from './loan-products.service.js';
import { LoanProduct, LoanProductSchema } from './schemas/loan-product.schema.js';

@Global()
@Module({
  imports: [MongooseModule.forFeature([{ name: LoanProduct.name, schema: LoanProductSchema }])],
  controllers: [LoanProductsController],
  providers: [LoanProductsService],
  exports: [LoanProductsService],
})
export class LoanProductsModule {}
