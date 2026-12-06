import { addDaysUtc, addMonthsUtc, businessToday, diffDays, toDateOnlyString } from '../src/common/utils/dates.js';
import { ADMIN, API, auth, createStaff, createTestApp, loginReady, type Session, type TestContext } from './support/test-app.js';

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 1)]);
const LKR = (rupees: number) => rupees * 100;

describe('Lending lifecycle (e2e)', () => {
  let ctx: TestContext;
  let admin: Session;
  let officer: Session;
  let credit: Session;
  let manager: Session;
  let cashier: Session;
  let branchId: string;
  let productId: string;
  let customerId: string;
  let applicationId: string;
  let loanId: string;
  let lastReceiptId: string;

  const today = businessToday();
  const disbursementDate = addDaysUtc(today, -70);

  const get = (s: Session, path: string) => ctx.http().get(`${API}${path}`).set(auth(s));
  const post = (s: Session, path: string, body: object = {}) => ctx.http().post(`${API}${path}`).set(auth(s)).send(body);

  async function trialBalance() {
    const res = await get(admin, '/accounting/reports/trial-balance');
    expect(res.status).toBe(200);
    const line = (code: string) => (res.body.data.lines as Array<{ code: string; balanceCents: number }>).find((l) => l.code === code)?.balanceCents ?? 0;
    return { balanced: res.body.data.balanced as boolean, line };
  }

  beforeAll(async () => {
    ctx = await createTestApp();
    admin = await loginReady(ctx, ADMIN.email, ADMIN.password);
    branchId = admin.user.branch._id;
    officer = await createStaff(ctx, admin, { email: 'officer@test.lk', roleCodes: ['LOAN_OFFICER'], branchId });
    credit = await createStaff(ctx, admin, { email: 'credit@test.lk', roleCodes: ['CREDIT_OFFICER'], branchId });
    manager = await createStaff(ctx, admin, { email: 'manager@test.lk', roleCodes: ['BRANCH_MANAGER'], branchId });
    cashier = await createStaff(ctx, admin, { email: 'cashier@test.lk', roleCodes: ['CASHIER'], branchId });
  }, 180_000);

  afterAll(async () => {
    await ctx?.close();
  });

  it('creates a loan product and previews a schedule', async () => {
    const res = await post(admin, '/loan-products', {
      code: 'PL-STD',
      name: 'Personal Loan',
      interestMethod: 'REDUCING_BALANCE',
      annualInterestRate: 24,
      repaymentFrequency: 'MONTHLY',
      minAmountCents: LKR(10_000),
      maxAmountCents: LKR(1_000_000),
      minTenure: 3,
      maxTenure: 36,
      processingFee: { type: 'PERCENT', value: 2 },
      documentationFee: { type: 'FIXED', value: LKR(1_500) },
      penaltyRatePerMonth: 3,
      graceDays: 3,
    });
    expect(res.status).toBe(201);
    productId = res.body.data._id;

    const calc = await post(officer, '/loans/calculator', { productId, principalCents: LKR(100_000), tenure: 6 });
    expect(calc.status).toBe(200);
    expect(calc.body.data.rows).toHaveLength(6);
    expect(calc.body.data.fees).toMatchObject({ processingFeeCents: LKR(2_000), documentationFeeCents: LKR(1_500), netDisbursementCents: LKR(96_500) });
  });

  it('onboards a customer through KYC with maker-checker', async () => {
    const res = await post(officer, '/customers', {
      type: 'INDIVIDUAL',
      fullName: 'Kamal Perera',
      nic: '198534000937',
      mobile: '0771234567',
      monthlyIncomeCents: LKR(150_000),
      address: { line1: '12 Galle Road', city: 'Colombo 03', district: 'Colombo', province: 'Western' },
    });
    expect(res.status).toBe(201);
    customerId = res.body.data._id;

    for (const category of ['NIC_FRONT', 'NIC_BACK', 'PROOF_OF_ADDRESS']) {
      const up = await ctx
        .http()
        .post(`${API}/documents`)
        .set(auth(officer))
        .field('entityType', 'CUSTOMER')
        .field('entityId', customerId)
        .field('category', category)
        .attach('file', PNG, { filename: `${category}.png`, contentType: 'image/png' });
      expect(up.status).toBe(201);
    }
    expect((await post(officer, `/customers/${customerId}/kyc/submit`)).status).toBe(200);
    // The maker cannot verify their own submission (and lacks the permission anyway)
    expect((await post(officer, `/customers/${customerId}/kyc/verify`, { riskRating: 'LOW' })).status).toBe(403);
    const verified = await post(credit, `/customers/${customerId}/kyc/verify`, { riskRating: 'LOW' });
    expect(verified.status).toBe(200);
  });

  it('takes an application through submit → review → recommend → approve', async () => {
    const created = await post(officer, '/loan-applications', { customerId, productId, requestedAmountCents: LKR(100_000), tenure: 6, purpose: 'Home improvement' });
    expect(created.status).toBe(201);
    expect(created.body.data.status).toBe('DRAFT');
    expect(created.body.data.applicationNumber).toMatch(/^APP-HO-\d{4}-00001$/);
    applicationId = created.body.data._id;

    // Outside product limits
    const tooBig = await ctx.http().patch(`${API}/loan-applications/${applicationId}`).set(auth(officer)).send({ requestedAmountCents: LKR(5_000_000) });
    expect(tooBig.status).toBe(400);

    const submitted = await post(officer, `/loan-applications/${applicationId}/submit`);
    expect(submitted.status).toBe(200);
    expect(submitted.body.data.status).toBe('SUBMITTED');
    expect(submitted.body.data.approvalTier.roleCodes).toContain('BRANCH_MANAGER');

    const inbox = await get(credit, '/loan-applications/inbox');
    expect(inbox.body.data.map((a: { _id: string }) => a._id)).toContain(applicationId);

    expect((await post(officer, `/loan-applications/${applicationId}/recommend`, {})).status).toBe(403);
    expect((await post(credit, `/loan-applications/${applicationId}/start-review`)).body.data.status).toBe('UNDER_REVIEW');
    const recommended = await post(credit, `/loan-applications/${applicationId}/recommend`, {
      comments: 'Stable income',
      creditAssessment: { monthlyIncomeCents: LKR(150_000), monthlyExpensesCents: LKR(60_000), existingObligationsCents: LKR(10_000) },
    });
    expect(recommended.status).toBe(200);
    expect(recommended.body.data.status).toBe('RECOMMENDED');
    expect(recommended.body.data.creditAssessment.debtServiceRatio).toBeGreaterThan(0);

    expect((await post(credit, `/loan-applications/${applicationId}/approve`, {})).status).toBe(403);
    const approved = await post(manager, `/loan-applications/${applicationId}/approve`, { comments: 'Approved' });
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('APPROVED');
    expect(approved.body.data.history.map((h: { action: string }) => h.action)).toEqual(['SUBMIT', 'START_REVIEW', 'RECOMMEND', 'APPROVE']);
  });

  it('blocks self-approval (maker-checker) and enforces approval authority', async () => {
    const own = await post(manager, '/loan-applications', { customerId, productId, requestedAmountCents: LKR(400_000), tenure: 12, purpose: 'Business' });
    expect(own.status).toBe(201);
    const id = own.body.data._id;
    await post(manager, `/loan-applications/${id}/submit`);
    expect((await post(manager, `/loan-applications/${id}/start-review`)).body.code).toBe('MAKER_CHECKER');
    await post(credit, `/loan-applications/${id}/recommend`, {
      creditAssessment: { monthlyIncomeCents: LKR(150_000), monthlyExpensesCents: 0, existingObligationsCents: 0 },
    });
    const self = await post(manager, `/loan-applications/${id}/approve`, {});
    expect(self.status).toBe(403);
    expect(self.body.code).toBe('MAKER_CHECKER');

    // Above the branch tier: a branch manager lacks the authority
    const big = await post(officer, '/loan-applications', { customerId, productId, requestedAmountCents: LKR(900_000), tenure: 24, purpose: 'Vehicle' });
    const bigId = big.body.data._id;
    await post(officer, `/loan-applications/${bigId}/submit`);
    await post(credit, `/loan-applications/${bigId}/recommend`, {
      creditAssessment: { monthlyIncomeCents: LKR(400_000), monthlyExpensesCents: 0, existingObligationsCents: 0 },
    });
    const denied = await post(manager, `/loan-applications/${bigId}/approve`, {});
    expect(denied.status).toBe(403);
    expect(denied.body.code).toBe('APPROVAL_AUTHORITY');
  });

  it('disburses (back-dated) with schedule, voucher and balanced journal', async () => {
    const res = await post(cashier, '/disbursements', {
      applicationId,
      date: toDateOnlyString(disbursementDate),
      paymentMethod: 'CASH',
      cashAccountCode: '1110',
    });
    expect(res.status).toBe(201);
    expect(res.body.data.loanNumber).toMatch(/^LN-HO-\d{4}-00001$/);
    loanId = res.body.data.loanId;

    const again = await post(cashier, '/disbursements', { applicationId, paymentMethod: 'CASH', cashAccountCode: '1110' });
    expect(again.status).toBe(400);

    const schedule = await get(officer, `/loans/${loanId}/schedule`);
    expect(schedule.body.data).toHaveLength(6);
    expect(schedule.body.data.reduce((s: number, i: { principalDueCents: number }) => s + i.principalDueCents, 0)).toBe(LKR(100_000));

    const tb = await trialBalance();
    expect(tb.balanced).toBe(true);
    expect(tb.line('1210')).toBe(LKR(100_000));
    expect(tb.line('1110')).toBe(-LKR(96_500));
    expect(tb.line('4210')).toBe(LKR(2_000));
    expect(tb.line('4220')).toBe(LKR(1_500));
  });

  it('computes arrears and accrues default interest idempotently', async () => {
    const run = await post(manager, '/loans/arrears/run');
    expect(run.status).toBe(200);
    expect(run.body.data.status).toBe('COMPLETED');
    expect(run.body.data.stats.penaltyChargedCents).toBeGreaterThan(0);

    const rerun = await post(manager, '/loans/arrears/run');
    expect(rerun.body.data.stats.penaltyChargedCents).toBe(0);

    const loan = (await get(officer, `/loans/${loanId}`)).body.data;
    const expectedDpd = diffDays(today, addMonthsUtc(disbursementDate, 1));
    expect(loan.dpd).toBe(expectedDpd);
    expect(loan.overdueInstallments).toBeGreaterThanOrEqual(2);
    expect(loan.penaltyOutstandingCents).toBeGreaterThan(0);
    expect(loan.arrearsBucket).toBe('DPD_31_60');
  });

  it('allocates receipts penalty → interest → principal and closes the loan when settled', async () => {
    const [inst1] = (await get(cashier, `/loans/${loanId}/schedule`)).body.data;
    const first = await post(cashier, '/repayments', { loanId, amountCents: LKR(10_000), paymentMethod: 'CASH', cashAccountCode: '1110' });
    expect(first.status).toBe(201);
    expect(first.body.data.receiptNumber).toMatch(/^RCP-HO-\d{4}-000001$/);
    // Oldest installment first; within it penalty, then interest, then principal
    expect(first.body.data.allocations[0]).toMatchObject({ installmentNo: 1, penaltyCents: inst1.penaltyChargedCents, interestCents: inst1.interestDueCents });
    expect(first.body.data.principalCents + first.body.data.interestCents + first.body.data.penaltyCents).toBe(LKR(10_000));

    const mid = (await get(cashier, `/loans/${loanId}`)).body.data;
    const over = await post(cashier, '/repayments', { loanId, amountCents: mid.totalOutstandingCents + 1, paymentMethod: 'CASH', cashAccountCode: '1110' });
    expect(over.status).toBe(400);
    expect(over.body.code).toBe('OVERPAYMENT');

    const settle = await post(cashier, '/repayments', { loanId, amountCents: mid.totalOutstandingCents, paymentMethod: 'BANK_TRANSFER', cashAccountCode: '1110', reference: 'TRX-1' });
    expect(settle.status).toBe(201);
    lastReceiptId = settle.body.data._id;

    const closed = (await get(cashier, `/loans/${loanId}`)).body.data;
    expect(closed.status).toBe('CLOSED');
    expect(closed.totalOutstandingCents).toBe(0);
    expect(closed.dpd).toBe(0);

    const tb = await trialBalance();
    expect(tb.balanced).toBe(true);
    expect(tb.line('1210')).toBe(0);
    expect(tb.line('4100')).toBe(closed.interestPaidCents);
    expect(tb.line('4300')).toBe(closed.penaltyPaidCents);

    const statement = (await get(officer, `/loans/${loanId}/statement`)).body.data;
    expect(statement.lines.at(-1).principalBalanceCents).toBe(0);
  });

  it('reverses a receipt (four-eyes), reopening the loan', async () => {
    expect((await post(cashier, `/repayments/${lastReceiptId}/reverse`, { reason: 'Bounced' })).status).toBe(403);
    const reversed = await post(manager, `/repayments/${lastReceiptId}/reverse`, { reason: 'Cheque returned' });
    expect(reversed.status, JSON.stringify(reversed.body)).toBe(200);
    expect(reversed.body.data.status).toBe('REVERSED');
    expect((await post(manager, `/repayments/${lastReceiptId}/reverse`, { reason: 'again' })).status).toBe(400);

    const loan = (await get(officer, `/loans/${loanId}`)).body.data;
    expect(loan.status).toBe('ACTIVE');
    expect(loan.totalOutstandingCents).toBeGreaterThan(0);

    const tb = await trialBalance();
    expect(tb.balanced).toBe(true);
    expect(tb.line('1210')).toBe(loan.principalOutstandingCents);
  });

  it('rejects postings into a closed fiscal period', async () => {
    const periods = (await get(admin, '/accounting/periods')).body.data as Array<{ _id: string; startDate: string; endDate: string }>;
    const iso = disbursementDate.toISOString();
    const period = periods.find((p) => p.startDate <= iso && p.endDate >= iso)!;
    expect(period).toBeDefined();
    expect((await post(admin, `/accounting/periods/${period._id}/close`)).status).toBe(200);

    const res = await post(cashier, '/repayments', {
      loanId,
      amountCents: LKR(1_000),
      paymentDate: toDateOnlyString(disbursementDate),
      paymentMethod: 'CASH',
      cashAccountCode: '1110',
    });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('PERIOD_CLOSED');
    expect((await post(admin, `/accounting/periods/${period._id}/reopen`)).status).toBe(200);
  });

  it('runs collections: worklist, assignment and a kept promise-to-pay', async () => {
    const collector = await createStaff(ctx, admin, { email: 'collector@test.lk', roleCodes: ['COLLECTION_OFFICER'], branchId });
    const list = await get(manager, '/collections/worklist');
    expect(list.status).toBe(200);
    expect(list.body.data.map((l: { _id: string }) => l._id)).toContain(loanId);
    expect((await get(cashier, '/collections/worklist')).status).toBe(403);

    expect((await post(manager, '/collections/assign', { loanIds: [loanId], officerId: cashier.user.id })).status).toBe(400);
    expect((await post(manager, '/collections/assign', { loanIds: [loanId], officerId: collector.user.id })).body.data.updated).toBe(1);
    const mine = await get(collector, '/collections/worklist?mine=true');
    expect(mine.body.meta.total).toBe(1);

    // A call whose outcome is a promise records the promise (it used to be dropped silently).
    const promiseIn = (days: number, amount: number) => ({ amountCents: LKR(amount), promisedDate: toDateOnlyString(addDaysUtc(today, days)) });
    const callPromise = await post(collector, `/collections/loans/${loanId}/actions`, { type: 'CALL', outcome: 'PROMISED', promise: promiseIn(3, 4_000) });
    expect(callPromise.status).toBe(201);
    expect(callPromise.body.data.promise).toMatchObject({ status: 'PENDING', amountCents: LKR(4_000) });
    expect((await post(collector, `/collections/loans/${loanId}/actions`, { type: 'VISIT', outcome: 'PROMISED' })).status).toBe(400);
    expect((await post(collector, `/collections/loans/${loanId}/actions`, { type: 'CALL', outcome: 'CONTACTED', promise: promiseIn(3, 1_000) })).status).toBe(400);

    const ptp = await post(collector, `/collections/loans/${loanId}/actions`, {
      type: 'PROMISE_TO_PAY',
      outcome: 'PROMISED',
      notes: 'Will pay on salary day',
      promise: { amountCents: LKR(5_000), promisedDate: toDateOnlyString(addDaysUtc(today, 7)) },
    });
    expect(ptp.status).toBe(201);
    expect(ptp.body.data.promise.status).toBe('PENDING');

    const paid = await post(collector, '/repayments', { loanId, amountCents: LKR(5_000), paymentMethod: 'CASH', cashAccountCode: '1110' });
    expect(paid.status).toBe(201);
    const actions = (await get(collector, `/collections/loans/${loanId}/actions`)).body.data;
    expect(actions[0].promise).toMatchObject({ status: 'KEPT', paidCents: LKR(5_000) });
    expect(actions.find((a: { _id: string }) => a._id === callPromise.body.data._id).promise.status).toBe('SUPERSEDED');

    const summary = (await get(manager, '/collections/summary')).body.data;
    expect(summary.promises.KEPT.count).toBe(1);
    expect(summary.buckets.find((b: { code: string }) => b.code === 'CURRENT')).toBeDefined();
  });

  it('serves role-aware dashboard KPIs and reports with CSV export', async () => {
    const dash = (await get(admin, '/dashboard/summary')).body.data;
    expect(dash.lending.portfolio.activeLoans).toBe(1);
    expect(dash.lending.trend).toHaveLength(12);
    expect(dash.lending.pipeline.RECOMMENDED.count).toBe(2);
    expect(dash.customers.activeCustomers).toBe(1);

    const cashierDash = (await get(cashier, '/dashboard/summary')).body.data;
    expect(cashierDash.frontOffice).toBeNull();

    const portfolio = await get(manager, '/reports/portfolio');
    expect(portfolio.status).toBe(200);
    expect(portfolio.body.data.rows).toHaveLength(1);
    expect(portfolio.body.data.columns).toBeUndefined();

    const from = toDateOnlyString(disbursementDate);
    const csv = await get(manager, `/reports/collections?from=${from}&format=csv`);
    expect(csv.status).toBe(200);
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.text).toContain('RCP-HO-');
    const register = (await get(manager, `/reports/collections?from=${from}`)).body.data;
    expect(register.totals.reversed).toBe(1);

    expect((await get(cashier, '/reports/portfolio')).status).toBe(403);
    expect((await get(credit, '/reports/portfolio?format=csv')).status).toBe(403);
  });

  it('records the lifecycle in the audit log', async () => {
    const res = await get(admin, `/audit-logs?entity=loans&limit=50`);
    expect(res.status).toBe(200);
    expect(res.body.data.map((a: { action: string }) => a.action)).toContain('loan.disburse');
  });
});
