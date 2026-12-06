/**
 * pnpm seed:demo — OPTIONAL demonstration data for training / UAT.
 *
 * Creates two extra branches, four demo staff users, three loan products,
 * twelve customers (flagged isDemo) and loans in different repayment states.
 * Every money movement goes through the real services, so all journal entries
 * are balanced and the reports reconcile.
 *
 * Safety: refuses to run in production, before `pnpm seed`, or twice.
 * Demo users get SEED_DEMO_PASSWORD (never printed) and must change it at first login.
 */
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import { AppModule } from '../app.module.js';
import { AuthService } from '../auth/auth.service.js';
import { BranchesService } from '../branches/branches.service.js';
import type { AuthUser } from '../common/interfaces/auth-user.interface.js';
import { PasswordService } from '../common/security/password.service.js';
import { addDaysUtc, businessToday, toDateOnlyString } from '../common/utils/dates.js';
import { CustomersService } from '../customers/customers.service.js';
import { Customer } from '../customers/schemas/customer.schema.js';
import { DisbursementsService } from '../disbursements/disbursements.service.js';
import { LoanProductsService } from '../loan-products/loan-products.service.js';
import { LoanProduct } from '../loan-products/schemas/loan-product.schema.js';
import { ArrearsJobService } from '../loans/arrears-job.service.js';
import { LoanApplicationsService } from '../loans/loan-applications.service.js';
import { LoansService } from '../loans/loans.service.js';
import { RepaymentsService } from '../repayments/repayments.service.js';
import { Role } from '../roles/schemas/role.schema.js';
import { Branch } from '../branches/schemas/branch.schema.js';
import { User } from '../users/schemas/user.schema.js';
import { UsersService } from '../users/users.service.js';
import { SettingsDoc } from '../settings/schemas/settings.schema.js';
import { describeScriptError } from './script-error.js';
import { JournalService } from '../accounting/journal.service.js';
import { TransactionService } from '../database/transaction.service.js';
import { Types } from 'mongoose';

type Behaviour = 'GOOD' | 'LATE' | 'BAD' | 'CLOSED';
const LKR = (rupees: number) => rupees * 100;

const FIRST = ['Kamal', 'Nimal', 'Sunil', 'Chamari', 'Dilani', 'Ruwan', 'Tharindu', 'Ishara', 'Lakmal', 'Sanduni', 'Mahesh', 'Fathima'];
const LAST = ['Perera', 'Fernando', 'Silva', 'Jayasinghe', 'Wickramasinghe', 'Bandara', 'Herath', 'Dissanayake', 'Gunawardena', 'Rajapaksha', 'Kumara', 'Rizvi'];
const BEHAVIOUR: Behaviour[] = ['GOOD', 'GOOD', 'LATE', 'BAD', 'CLOSED', 'GOOD', 'LATE', 'GOOD', 'BAD', 'GOOD', 'CLOSED', 'GOOD'];
const DISBURSED_DAYS_AGO = [300, 250, 210, 180, 280, 120, 100, 80, 60, 45, 200, 15];

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') throw new Error('Demo data is never loaded in production');
  const demoPassword = process.env.SEED_DEMO_PASSWORD;
  if (!demoPassword) throw new Error('Set SEED_DEMO_PASSWORD in backend/.env (used for the demo staff accounts)');

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const model = <T>(name: string) => app.get<Model<T>>(getModelToken(name));
    if (!(await model<SettingsDoc>(SettingsDoc.name).exists({ _id: 'global' }))) throw new Error('Run `pnpm seed` first');
    if (await model<Customer>(Customer.name).exists({ isDemo: true })) {
      console.log('ℹ Demo data is already present — nothing to do.');
      return;
    }
    app.get(PasswordService).assertPolicy(demoPassword, 10, { email: 'demo@example.com' });

    const authService = app.get(AuthService);
    const asUser = (id: unknown): Promise<AuthUser> => authService.buildAuthUser({ sub: String(id) } as Parameters<AuthService['buildAuthUser']>[0]);
    const superRole = await model<Role>(Role.name).findOne({ code: 'SUPER_ADMIN' }).lean().exec();
    const adminDoc = await model<User>(User.name).findOne({ roleIds: superRole?._id, status: 'ACTIVE' }).lean().exec();
    if (!adminDoc) throw new Error('No active Super Administrator found — run `pnpm seed` with SEED_ADMIN_* first');
    const admin = await asUser(adminDoc._id);

    // ── Branches ───────────────────────────────────────────────────────
    const branchModel = model<Branch>(Branch.name);
    const ho = (await branchModel.findOne({ isHeadOffice: true }).lean().exec()) ?? (await branchModel.findOne().lean().exec());
    const branchIds = [String(ho!._id)];
    for (const b of [
      { code: 'KDY', name: 'Kandy Branch', address: { line1: '45 Dalada Veediya', city: 'Kandy', district: 'Kandy', province: 'Central' } },
      { code: 'GAL', name: 'Galle Branch', address: { line1: '12 Main Street', city: 'Galle', district: 'Galle', province: 'Southern' } },
    ]) {
      const existing = await branchModel.findOne({ code: b.code }).lean().exec();
      branchIds.push(String(existing?._id ?? (await app.get(BranchesService).create(b as never, admin))._id));
    }

    // ── Staff ──────────────────────────────────────────────────────────
    const roles = await model<Role>(Role.name).find().lean().exec();
    const roleId = (code: string) => String(roles.find((r) => r.code === code)!._id);
    const users = app.get(UsersService);
    const userModel = model<User>(User.name);
    const hash = await app.get(PasswordService).hash(demoPassword);
    const staff: Record<string, AuthUser> = {};
    for (const [key, code, name] of [
      ['officer', 'LOAN_OFFICER', 'Demo Loan Officer'],
      ['credit', 'CREDIT_OFFICER', 'Demo Credit Officer'],
      ['manager', 'BRANCH_MANAGER', 'Demo Branch Manager'],
      ['cashier', 'CASHIER', 'Demo Cashier'],
    ] as const) {
      const email = `${key}@demo.example.com`;
      let doc = await userModel.findOne({ email }).lean().exec();
      if (!doc) {
        await users.create({ email, fullName: name, roleIds: [roleId(code)], branchId: branchIds[0], allowedBranchIds: branchIds } as never, admin);
        await userModel.updateOne({ email }, { $set: { passwordHash: hash, mustChangePassword: true } }).exec();
        doc = await userModel.findOne({ email }).lean().exec();
      }
      staff[key] = await asUser(doc!._id);
    }

    // ── Products ───────────────────────────────────────────────────────
    const productModel = model<LoanProduct>(LoanProduct.name);
    const productIds: string[] = [];
    for (const p of [
      { code: 'PL-STD', name: 'Personal Loan', loanType: 'PERSONAL', interestMethod: 'REDUCING_BALANCE', annualInterestRate: 26, repaymentFrequency: 'MONTHLY', minAmountCents: LKR(25_000), maxAmountCents: LKR(1_500_000), minTenure: 6, maxTenure: 48, processingFee: { type: 'PERCENT', value: 2 }, documentationFee: { type: 'FIXED', value: LKR(2_500) }, penaltyRatePerMonth: 3, graceDays: 3 },
      { code: 'BL-STD', name: 'Business Loan', loanType: 'BUSINESS', interestMethod: 'REDUCING_BALANCE', annualInterestRate: 24, repaymentFrequency: 'MONTHLY', minAmountCents: LKR(100_000), maxAmountCents: LKR(5_000_000), minTenure: 6, maxTenure: 60, processingFee: { type: 'PERCENT', value: 1.5 }, documentationFee: { type: 'FIXED', value: LKR(5_000) }, penaltyRatePerMonth: 2.5, graceDays: 5 },
      { code: 'MF-FLAT', name: 'Micro Enterprise Loan', loanType: 'MICROFINANCE', interestMethod: 'FLAT', annualInterestRate: 18, repaymentFrequency: 'MONTHLY', minAmountCents: LKR(10_000), maxAmountCents: LKR(300_000), minTenure: 3, maxTenure: 24, processingFee: { type: 'FIXED', value: LKR(1_000) }, documentationFee: { type: 'FIXED', value: 0 }, penaltyRatePerMonth: 3, graceDays: 3 },
    ]) {
      const existing = await productModel.findOne({ code: p.code }).lean().exec();
      productIds.push(String(existing?._id ?? (await app.get(LoanProductsService).create(p as never, admin))._id));
    }

    // ── Customers, applications, loans ─────────────────────────────────
    const customers = app.get(CustomersService);
    const customerModel = model<Customer>(Customer.name);
    const applications = app.get(LoanApplicationsService);
    const disbursements = app.get(DisbursementsService);
    const repayments = app.get(RepaymentsService);
    const loans = app.get(LoansService);
    const today = businessToday();

    // Opening capital, so the demo bank account funds the loans instead of going overdrawn.
    await app.get(TransactionService).run((session) =>
      app.get(JournalService).post(
        {
          date: addDaysUtc(today, -(Math.max(...DISBURSED_DAYS_AGO) + 5)),
          branchId: new Types.ObjectId(branchIds[0]),
          source: 'SYSTEM',
          narration: 'Opening stated capital (demo data)',
          lines: [
            { accountCode: '1120', debitCents: LKR(5_000_000), description: 'Capital deposited to bank' },
            { accountCode: '3100', creditCents: LKR(5_000_000), description: 'Stated capital' },
          ],
        },
        admin,
        session,
      ),
    );
    const amounts = [LKR(250_000), LKR(800_000), LKR(150_000), LKR(400_000), LKR(60_000), LKR(1_200_000), LKR(90_000), LKR(350_000), LKR(200_000), LKR(120_000), LKR(75_000), LKR(500_000)];
    const tenures = [12, 24, 12, 18, 6, 24, 9, 12, 12, 12, 6, 18];
    const districts = [
      { city: 'Colombo 05', district: 'Colombo', province: 'Western' },
      { city: 'Kandy', district: 'Kandy', province: 'Central' },
      { city: 'Galle', district: 'Galle', province: 'Southern' },
    ];
    let loansCreated = 0;
    let receipts = 0;

    for (let i = 0; i < FIRST.length; i++) {
      const female = ['Chamari', 'Dilani', 'Ishara', 'Sanduni', 'Fathima'].includes(FIRST[i]);
      const day = 100 + i * 15 + (female ? 500 : 0);
      const nic = `${1975 + i}${String(day).padStart(3, '0')}${String(1000 + i * 37).padStart(4, '0')}${i % 10}`;
      const branchIndex = i % 3;
      const customer = await customers.create(
        {
          type: 'INDIVIDUAL',
          branchId: branchIds[branchIndex],
          fullName: `${FIRST[i]} ${LAST[i]}`,
          nic,
          mobile: `07${(i % 8) + 1}${String(4_000_000 + i * 12_345).padStart(7, '0')}`,
          occupation: i % 2 ? 'Business owner' : 'Salaried employee',
          monthlyIncomeCents: LKR(80_000 + i * 15_000),
          address: { line1: `${10 + i} Temple Road`, ...districts[branchIndex] },
        } as never,
        staff.officer,
      );
      await customerModel
        .updateOne(
          { _id: customer._id },
          { $set: { isDemo: true, 'kyc.status': 'VERIFIED', 'kyc.riskRating': i % 4 === 3 ? 'MEDIUM' : 'LOW', 'kyc.reviewedAt': new Date(), 'kyc.reviewedBy': staff.credit.id, 'kyc.remarks': 'Demo data' } },
        )
        .exec();

      const product = productIds[i % 3 === 1 ? 1 : i % 3 === 2 ? 2 : 0];
      const amount = i % 3 === 2 ? Math.min(amounts[i], LKR(300_000)) : i % 3 === 1 ? Math.max(amounts[i], LKR(100_000)) : amounts[i];
      const app = await applications.create({ customerId: String(customer._id), productId: product, requestedAmountCents: amount, tenure: tenures[i], purpose: 'Demo facility' }, staff.officer);
      const id = String(app._id);
      await applications.submit(id, undefined, staff.officer);
      if (i === FIRST.length - 1) continue; // left SUBMITTED in the review queue
      await applications.recommend(
        id,
        { comments: 'Repayment capacity verified', creditAssessment: { monthlyIncomeCents: LKR(80_000 + i * 15_000), monthlyExpensesCents: LKR(30_000), existingObligationsCents: 0 } },
        staff.credit,
      );
      const approver = amount <= LKR(500_000) ? staff.manager : admin;
      await applications.approve(id, { comments: 'Approved' }, approver);

      const disbursed = await disbursements.disburse(
        id,
        { applicationId: id, date: toDateOnlyString(addDaysUtc(today, -DISBURSED_DAYS_AGO[i])), paymentMethod: i % 2 ? 'BANK_TRANSFER' : 'CASH', cashAccountCode: i % 2 ? '1120' : '1110' },
        staff.cashier,
      );
      loansCreated++;

      const schedule = (await loans.schedule(String(disbursed.loanId), staff.cashier)).filter((s) => s.dueDate <= today);
      const payable = BEHAVIOUR[i] === 'BAD' ? schedule.slice(0, 1) : BEHAVIOUR[i] === 'LATE' ? schedule.slice(0, Math.max(0, schedule.length - 2)) : schedule;
      for (const inst of payable) {
        await repayments.create(
          {
            loanId: String(disbursed.loanId),
            amountCents: inst.principalDueCents + inst.interestDueCents,
            paymentDate: toDateOnlyString(inst.dueDate),
            paymentMethod: 'CASH',
            cashAccountCode: '1110',
          },
          staff.cashier,
        );
        receipts++;
      }
    }

    const arrears = await app.get(ArrearsJobService).run('MANUAL', admin);
    console.log('✔ Demo data loaded');
    console.log(`  branches: ${branchIds.length}, products: ${productIds.length}, customers: ${FIRST.length}, loans: ${loansCreated}, receipts: ${receipts}`);
    console.log(`  arrears run: ${JSON.stringify(arrears.stats)}`);
    console.log('  demo staff (password = SEED_DEMO_PASSWORD, change at first login):');
    for (const key of Object.keys(staff)) console.log(`    ${key}@demo.example.com`);
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  console.error('✖ Demo seed failed:', describeScriptError(err));
  process.exit(1);
});
