import { Types } from 'mongoose';
import { addDaysUtc, businessToday, toDateOnlyString } from '../src/common/utils/dates.js';
import { ADMIN, API, auth, createStaff, createTestApp, loginReady, type Session, type TestContext } from './support/test-app.js';

const LKR = (rupees: number) => Math.round(rupees * 100);

describe('HR & payroll (e2e)', () => {
  let ctx: TestContext;
  let admin: Session;
  let hr: Session;
  let manager: Session;
  let accountant: Session;
  let staff: Session; // a cashier who is also employee A
  let branchId: string;
  let empA: string;
  let empB: string;
  let runId: string;
  let annualLeaveId: string;

  // Payroll month = the previous calendar month, so every date in it is in the past.
  const today = businessToday();
  const year = today.getUTCMonth() === 0 ? today.getUTCFullYear() - 1 : today.getUTCFullYear();
  const month = today.getUTCMonth() === 0 ? 12 : today.getUTCMonth();
  const start = new Date(Date.UTC(year, month - 1, 1));
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const working: string[] = [];
  for (let d = start; working.length < 6; d = addDaysUtc(d, 1)) if (d.getUTCDay() !== 0) working.push(toDateOnlyString(d));
  const ymd = (day: number) => toDateOnlyString(new Date(Date.UTC(year, month - 1, day)));

  const get = (s: Session, path: string) => ctx.http().get(`${API}${path}`).set(auth(s));
  const post = (s: Session, path: string, body: object = {}) => ctx.http().post(`${API}${path}`).set(auth(s)).send(body);
  const put = (s: Session, path: string, body: object) => ctx.http().put(`${API}${path}`).set(auth(s)).send(body);

  async function trialBalance() {
    const res = await get(admin, '/accounting/reports/trial-balance');
    const line = (code: string) => (res.body.data.lines as Array<{ code: string; balanceCents: number }>).find((l) => l.code === code)?.balanceCents ?? 0;
    return { balanced: res.body.data.balanced as boolean, line };
  }

  beforeAll(async () => {
    ctx = await createTestApp();
    admin = await loginReady(ctx, ADMIN.email, ADMIN.password);
    branchId = admin.user.branch._id;
    hr = await createStaff(ctx, admin, { email: 'hr@test.lk', roleCodes: ['HR_OFFICER'], branchId });
    manager = await createStaff(ctx, admin, { email: 'manager@test.lk', roleCodes: ['BRANCH_MANAGER'], branchId });
    accountant = await createStaff(ctx, admin, { email: 'accounts@test.lk', roleCodes: ['ACCOUNTANT'], branchId });
    staff = await createStaff(ctx, admin, { email: 'nimal@test.lk', roleCodes: ['CASHIER'], branchId, fullName: 'Nimal Silva' });
  }, 180_000);

  afterAll(async () => {
    await ctx?.close();
  });

  it('creates employees and hides pay details from managers', async () => {
    const a = await post(hr, '/hr/employees', {
      userId: staff.user.id,
      fullName: 'Nimal Silva',
      nic: '198534000937',
      mobile: '0771234567',
      designation: 'Cashier',
      department: 'Operations',
      employmentType: 'PERMANENT',
      joinDate: '2024-01-15',
      epfEligible: true,
      epfNumber: 'E1234',
      salary: {
        basicCents: LKR(100_000),
        allowances: [
          { name: 'Cost of living', amountCents: LKR(5_000), epfLiable: true },
          { name: 'Travelling', amountCents: LKR(10_000), epfLiable: false },
        ],
        deductions: [{ name: 'Staff loan', amountCents: LKR(5_000), kind: 'STAFF_LOAN' }],
      },
      bank: { bankName: 'Bank of Ceylon', branchName: 'Colombo Fort', accountNumber: '0081234567', accountName: 'N Silva' },
    });
    expect(a.status).toBe(201);
    expect(a.body.data.employeeNumber).toBe('EMP-000001');
    expect(a.body.data.gender).toBe('MALE'); // derived from the NIC
    empA = a.body.data._id;

    const b = await post(hr, '/hr/employees', {
      fullName: 'Ayesha Fernando',
      mobile: '0712345678',
      designation: 'Branch Accountant',
      employmentType: 'PROBATION',
      joinDate: ymd(16), // mid-month joiner: pro-rated
      epfEligible: true,
      salary: { basicCents: LKR(320_000), allowances: [], deductions: [] },
    });
    expect(b.status).toBe(201);
    empB = b.body.data._id;

    const seen = await get(manager, `/hr/employees/${empA}`);
    expect(seen.status).toBe(200);
    expect(seen.body.data.salary).toBeUndefined();
    expect(seen.body.data.bank).toBeUndefined();
    expect(seen.body.data.nic).toMatch(/^\*+0937$/);
    expect((await ctx.http().patch(`${API}/hr/employees/${empA}`).set(auth(manager)).send({ designation: 'X' })).status).toBe(403);

    // Audit trail never stores salary or bank details.
    const audit = await get(admin, `/audit-logs?entity=employees&limit=5`);
    expect(audit.status).toBe(200);
    expect(audit.body.data.length).toBeGreaterThan(0);
    expect(JSON.stringify(audit.body.data)).toContain('[HIDDEN]');
    expect(JSON.stringify(audit.body.data)).not.toContain('0081234567');
  });

  it('runs leave through self-service and maker-checker approval', async () => {
    const own = await post(staff, '/me/hr/leave', { leaveType: 'ANNUAL', fromDate: working[0], toDate: working[1], reason: 'Family event' });
    expect(own.status).toBe(201);
    expect(own.body.data.days).toBe(2);
    annualLeaveId = own.body.data._id;

    // Over the 14-day entitlement (2 already pending).
    const tooMuch = await post(staff, '/me/hr/leave', { leaveType: 'ANNUAL', fromDate: ymd(20), toDate: toDateOnlyString(addDaysUtc(new Date(Date.UTC(year, month - 1, 20)), 16)), reason: 'Long trip' });
    expect(tooMuch.status).toBe(400);
    // Overlapping dates are refused.
    expect((await post(staff, '/me/hr/leave', { leaveType: 'CASUAL', fromDate: working[1], toDate: working[1] })).status).toBe(400);

    // The employee cannot approve their own leave (and lacks the permission).
    expect((await post(staff, `/hr/leave/${annualLeaveId}/approve`)).status).toBe(403);
    expect((await post(hr, `/hr/leave/${annualLeaveId}/approve`, { note: 'Enjoy' })).body.data.status).toBe('APPROVED');

    // HR records unpaid leave; HR then cannot approve its own entry, the manager can.
    const unpaid = await post(hr, '/hr/leave', { employeeId: empA, leaveType: 'NO_PAY', fromDate: working[2], toDate: working[2] });
    expect(unpaid.status).toBe(201);
    expect((await post(hr, `/hr/leave/${unpaid.body.data._id}/approve`)).status).toBe(403);
    expect((await post(manager, `/hr/leave/${unpaid.body.data._id}/approve`)).status).toBe(200);

    const balances = await get(hr, `/hr/employees/${empA}/leave-balances?year=${year}`);
    expect(balances.body.data.find((b: { leaveType: string }) => b.leaveType === 'ANNUAL')).toMatchObject({ entitlement: 14, taken: 2, remaining: 12 });
  });

  it('marks attendance and summarises the month', async () => {
    const onLeave = await put(hr, '/hr/attendance/day', { date: working[0], entries: [{ employeeId: empA, status: 'PRESENT' }] });
    expect(onLeave.status).toBe(400);

    for (const [date, entry] of [
      [working[3], { employeeId: empA, status: 'ABSENT' }],
      [working[4], { employeeId: empA, status: 'HALF_DAY', checkIn: '08:30', checkOut: '12:30' }],
      [working[5], { employeeId: empA, status: 'PRESENT', checkIn: '08:30', checkOut: '21:30', overtimeHours: 10 }],
    ] as const) {
      const res = await put(hr, '/hr/attendance/day', { date, entries: [entry] });
      expect(res.status).toBe(200);
    }
    const future = await put(hr, '/hr/attendance/day', { date: toDateOnlyString(addDaysUtc(today, 2)), entries: [] });
    expect(future.status).toBe(400);

    const m = await get(hr, `/hr/attendance/month?year=${year}&month=${month}`);
    expect(m.status).toBe(200);
    const row = m.body.data.rows.find((r: { employee: { _id: string } }) => r.employee._id === empA);
    expect(row.summary).toMatchObject({ absent: 1, halfDays: 1, paidLeaveDays: 2, unpaidLeaveDays: 1, overtimeHours: 10, noPayDays: 2.5 });
    expect(row.days[working[0]]).toBe('L');
    expect(row.days[working[2]]).toBe('UL');
  });

  it('calculates payroll with EPF/ETF, overtime, no-pay and pro-rating', async () => {
    expect((await post(hr, '/hr/payroll', { year: today.getUTCFullYear() + 1, month: 1 })).status).toBe(400); // future month

    const run = await post(hr, '/hr/payroll', { year, month });
    expect(run.status).toBe(201);
    runId = run.body.data._id;
    expect((await post(hr, '/hr/payroll', { year, month })).status).toBe(409); // one live run per branch-month

    const slips = run.body.data.payslips as Array<Record<string, number> & { employeeId: string; _id: string; warnings: string[] }>;
    expect(slips).toHaveLength(2);
    const a = slips.find((s) => s.employeeId === empA)!;
    // OT 100,000 × 1.5 × 10 ÷ 240; no-pay (100,000 + 5,000) × 2.5 ÷ 30
    expect(a).toMatchObject({
      overtimeCents: LKR(6_250),
      noPayDays: 2.5,
      noPayCents: LKR(8_750),
      grossCents: LKR(112_500),
      epfLiableCents: LKR(96_250),
      epfEmployeeCents: LKR(7_700),
      epfEmployerCents: LKR(11_550),
      etfCents: LKR(2_887.5),
      apitCents: 0,
      staffLoanCents: LKR(5_000),
      netCents: LKR(99_800),
    });
    const b = slips.find((s) => s.employeeId === empB)!;
    expect(b.payableDays).toBe(daysInMonth - 15);
    expect(b.basicCents).toBe(Math.round((LKR(320_000) * (daysInMonth - 15)) / daysInMonth));
    expect(b.warnings).toContain('No bank account on file');

    const adjusted = await put(hr, `/hr/payroll/${runId}/payslips/${b._id}/adjustments`, { adjustments: [{ label: 'Joining bonus', amountCents: LKR(10_000), type: 'EARNING' }] });
    expect(adjusted.status).toBe(200);
    const b2 = (adjusted.body.data.payslips as typeof slips).find((s) => s.employeeId === empB)!;
    expect(b2.grossCents).toBe(b.grossCents + LKR(10_000));
    expect(b2.epfEmployeeCents).toBe(b.epfEmployeeCents); // bonus not EPF-liable
  });

  it('posts the payroll journal after maker-checker approval and locks the month', async () => {
    expect((await post(hr, `/hr/payroll/${runId}/submit`)).body.data.status).toBe('PENDING_APPROVAL');
    expect((await post(hr, `/hr/payroll/${runId}/approve`)).status).toBe(403); // no payroll.approve
    const rejected = await post(accountant, `/hr/payroll/${runId}/reject`, { reason: 'Check the joining bonus' });
    expect(rejected.body.data.status).toBe('DRAFT');
    await post(hr, `/hr/payroll/${runId}/submit`);

    const approved = await post(accountant, `/hr/payroll/${runId}/approve`);
    expect(approved.status).toBe(200);
    expect(approved.body.data.status).toBe('POSTED');
    const t = approved.body.data.totals;
    expect(t.employees).toBe(2);

    const tb = await trialBalance();
    expect(tb.balanced).toBe(true);
    expect(tb.line('2340')).toBe(t.netCents);
    expect(tb.line('2410')).toBe(t.epfEmployeeCents + t.epfEmployerCents);
    expect(tb.line('2420')).toBe(t.etfCents);
    expect(tb.line('1310')).toBe(-LKR(5_000)); // staff loan recovered (asset reduced)
    expect(tb.line('5210')).toBe(t.grossCents);

    // Month frozen: attendance and approved leave cannot change.
    const locked = await put(hr, '/hr/attendance/day', { date: working[5], entries: [{ employeeId: empA, status: 'ABSENT' }] });
    expect(locked.status).toBe(400);
    expect(locked.body.code).toBe('PAYROLL_LOCKED');
    expect((await post(hr, `/hr/leave/${annualLeaveId}/cancel`)).status).toBe(400);
    expect((await post(hr, `/hr/payroll/${runId}/cancel`)).status).toBe(400);
  });

  it('releases payslips to the employee only', async () => {
    const me = await get(staff, '/me/hr');
    expect(me.body.data.linked).toBe(true);
    expect(me.body.data.employee.salary).toBeUndefined();
    expect(me.body.data.employee.bank.accountNumber).toBe('••••4567');
    const [slip] = me.body.data.payslips as Array<{ _id: string; netCents: number }>;
    expect(slip.netCents).toBe(LKR(99_800));
    const own = await get(staff, `/me/hr/payslips/${slip._id}`);
    expect(own.status).toBe(200);
    expect(own.body.data.employee.accountNumber).toBe('••••4567'); // masked on the printable payslip too
    expect((await get(manager, `/me/hr/payslips/${slip._id}`)).status).toBe(404); // manager has no employee record
    expect((await get(manager, '/me/hr')).body.data.linked).toBe(false);
  });

  it('pays salaries from a bank account and clears salaries payable', async () => {
    expect((await post(accountant, `/hr/payroll/${runId}/pay`, { accountCode: '5210' })).status).toBe(400); // not cash/bank
    const paid = await post(accountant, `/hr/payroll/${runId}/pay`, { accountCode: '1120' });
    expect(paid.status).toBe(200);
    expect(paid.body.data.status).toBe('PAID');
    const tb = await trialBalance();
    expect(tb.balanced).toBe(true);
    expect(tb.line('2340')).toBe(0);

    const bank = await get(hr, `/hr/payroll/${runId}/bank-transfer.csv`);
    expect(bank.status).toBe(200);
    expect(bank.text).toContain('0081234567');
    expect((await get(manager, `/hr/payroll/${runId}/register.csv`)).status).toBe(403); // no payroll.read
  });

  it('grants new permissions to existing system roles once on upgrade', async () => {
    const { SeedService } = await import('../src/seed/seed.service.js');
    const roles = ctx.app.get('RoleModel', { strict: false }) as import('mongoose').Model<{ code: string; permissions: string[]; seededGrants: string[] }>;
    // Simulate an installation from before the HR release.
    await roles.updateOne({ code: 'BRANCH_MANAGER' }, { $pull: { permissions: { $in: ['leave.approve', 'attendance.manage'] } }, $set: { seededGrants: [] } }).exec();
    await ctx.app.get(SeedService).run();
    let bm = await roles.findOne({ code: 'BRANCH_MANAGER' }).lean().exec();
    expect(bm!.permissions).toEqual(expect.arrayContaining(['leave.approve', 'attendance.manage']));
    // An administrator's later removal sticks on the next seed.
    await roles.updateOne({ code: 'BRANCH_MANAGER' }, { $pull: { permissions: 'leave.approve' } }).exec();
    await ctx.app.get(SeedService).run();
    bm = await roles.findOne({ code: 'BRANCH_MANAGER' }).lean().exec();
    expect(bm!.permissions).not.toContain('leave.approve');
    expect(Types.ObjectId.isValid(String((bm as unknown as { _id: unknown })._id))).toBe(true);
  });
});
