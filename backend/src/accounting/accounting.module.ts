import { Global, Module, type OnModuleInit } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { SeedService } from '../seed/seed.service.js';
import { AccountingController } from './accounting.controller.js';
import { AccountsService } from './accounts.service.js';
import { JournalService } from './journal.service.js';
import { LedgerService } from './ledger.service.js';
import { PeriodsService } from './periods.service.js';
import { FiscalPeriod, FiscalPeriodSchema } from './schemas/fiscal-period.schema.js';
import { GlAccount, GlAccountSchema } from './schemas/gl-account.schema.js';
import { JournalEntry, JournalEntrySchema } from './schemas/journal-entry.schema.js';

@Global()
@Module({
  imports: [
    MongooseModule.forFeature([
      { name: GlAccount.name, schema: GlAccountSchema },
      { name: JournalEntry.name, schema: JournalEntrySchema },
      { name: FiscalPeriod.name, schema: FiscalPeriodSchema },
    ]),
  ],
  controllers: [AccountingController],
  providers: [AccountsService, JournalService, PeriodsService, LedgerService],
  exports: [AccountsService, JournalService, PeriodsService, LedgerService],
})
export class AccountingModule implements OnModuleInit {
  constructor(
    private readonly seed: SeedService,
    private readonly accounts: AccountsService,
  ) {}

  onModuleInit(): void {
    this.seed.register('chartOfAccounts', () => this.accounts.seedDefaults());
  }
}
