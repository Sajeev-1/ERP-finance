import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../settings/settings.defaults.js';
import { calculatePayslip, monthlyApit, type PayslipInput } from './payroll.calculator.js';

const rules = DEFAULT_SETTINGS.payroll;
const LKR = (rupees: number) => Math.round(rupees * 100);

const base: PayslipInput = {
  basicCents: LKR(100_000),
  allowances: [
    { name: 'Travelling', amountCents: LKR(10_000), epfLiable: false },
    { name: 'Cost of living', amountCents: LKR(5_000), epfLiable: true },
  ],
  deductions: [{ name: 'Staff loan', amountCents: LKR(5_000), kind: 'STAFF_LOAN' }],
  adjustments: [],
  overtimeHours: 10,
  noPayDays: 1,
  payableDays: 31,
  daysInMonth: 31,
  epfEligible: true,
};

describe('monthlyApit (2025/26 slabs)', () => {
  it.each([
    [0, 0],
    [150_000, 0], // exactly the monthly relief
    [200_000, 3_000], // 50,000 × 6%
    [300_000, 18_500], // (1M × 6% + 500k × 18% + 300k × 24%) ÷ 12
    [500_000, 86_000], // (60k + 90k + 120k + 150k + 1.7M × 36%) ÷ 12
  ])('LKR %d a month → LKR %d', (monthly, tax) => {
    expect(monthlyApit(LKR(monthly), rules.apitSlabs)).toBe(LKR(tax));
  });
});

describe('calculatePayslip', () => {
  it('computes overtime, no-pay, EPF/ETF and net pay', () => {
    const p = calculatePayslip(base, rules);
    expect(p.overtimeCents).toBe(LKR(6_250)); // 100,000 × 1.5 × 10 ÷ 240
    expect(p.noPayCents).toBe(LKR(3_500)); // (100,000 + 5,000) ÷ 30
    expect(p.grossCents).toBe(LKR(117_750));
    expect(p.epfLiableCents).toBe(LKR(101_500));
    expect(p.epfEmployeeCents).toBe(LKR(8_120));
    expect(p.epfEmployerCents).toBe(LKR(12_180));
    expect(p.etfCents).toBe(LKR(3_045));
    expect(p.apitCents).toBe(0);
    expect(p.staffLoanCents).toBe(LKR(5_000));
    expect(p.netCents).toBe(LKR(104_630));
    expect(p.warnings).toEqual([]);
  });

  it('balances: gross + employer costs = statutory payables + deductions + net', () => {
    const p = calculatePayslip({ ...base, basicCents: LKR(320_000), adjustments: [{ label: 'Bonus', amountCents: LKR(25_000), type: 'EARNING', epfLiable: false }] }, rules);
    const debits = p.grossCents + p.epfEmployerCents + p.etfCents;
    const credits = p.epfEmployeeCents + p.epfEmployerCents + p.etfCents + p.apitCents + p.staffLoanCents + p.otherDeductionsCents + p.netCents;
    expect(p.apitCents).toBeGreaterThan(0);
    expect(debits).toBe(credits);
  });

  it('pro-rates basic and allowances for part of the month', () => {
    const p = calculatePayslip({ ...base, payableDays: 15, daysInMonth: 30, overtimeHours: 0, noPayDays: 0, deductions: [] }, rules);
    expect(p.basicCents).toBe(LKR(50_000));
    expect(p.allowances.map((a) => a.amountCents)).toEqual([LKR(5_000), LKR(2_500)]);
    expect(p.grossCents).toBe(LKR(57_500));
  });

  it('skips EPF and ETF for employees who are not covered', () => {
    const p = calculatePayslip({ ...base, epfEligible: false }, rules);
    expect([p.epfEmployeeCents, p.epfEmployerCents, p.etfCents]).toEqual([0, 0, 0]);
  });

  it('caps no-pay at the month’s pay and flags negative net pay', () => {
    const p = calculatePayslip({ ...base, allowances: [], noPayDays: 45, deductions: [{ name: 'Advance', amountCents: LKR(20_000), kind: 'OTHER' }] }, rules);
    expect(p.noPayCents).toBe(LKR(100_000));
    expect(p.netCents).toBeLessThan(0);
    expect(p.warnings).toHaveLength(2);
  });

  it('treats deduction adjustments as other deductions', () => {
    const p = calculatePayslip({ ...base, deductions: [], adjustments: [{ label: 'Salary advance', amountCents: LKR(7_500), type: 'DEDUCTION', epfLiable: false }] }, rules);
    expect(p.otherDeductionsCents).toBe(LKR(7_500));
    expect(p.deductions).toEqual([{ name: 'Salary advance', amountCents: LKR(7_500), kind: 'OTHER' }]);
  });
});
