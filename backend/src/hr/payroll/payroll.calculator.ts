import { percentOf, roundHalfUp, sumCents } from '../../common/utils/money.js';
import type { SystemSettings } from '../../settings/settings.defaults.js';
import type { AdjustmentType, DeductionKind } from '../hr.constants.js';

export type PayrollRules = Pick<
  SystemSettings['payroll'],
  'epfEmployeePct' | 'epfEmployerPct' | 'etfEmployerPct' | 'overtimeHourlyDivisor' | 'overtimeMultiplier' | 'noPayDivisor' | 'apitSlabs'
>;

export interface PayslipInput {
  basicCents: number;
  allowances: Array<{ name: string; amountCents: number; epfLiable: boolean }>;
  deductions: Array<{ name: string; amountCents: number; kind: DeductionKind }>;
  adjustments: Array<{ label: string; amountCents: number; type: AdjustmentType; epfLiable: boolean }>;
  overtimeHours: number;
  noPayDays: number;
  /** Calendar days employed in the month (joiners and leavers are pro-rated). */
  payableDays: number;
  daysInMonth: number;
  epfEligible: boolean;
}

export interface PayslipFigures {
  basicCents: number;
  allowances: Array<{ name: string; amountCents: number; epfLiable: boolean }>;
  overtimeCents: number;
  noPayCents: number;
  earningAdjustmentsCents: number;
  grossCents: number;
  epfLiableCents: number;
  epfEmployeeCents: number;
  epfEmployerCents: number;
  etfCents: number;
  apitCents: number;
  deductions: Array<{ name: string; amountCents: number; kind: DeductionKind }>;
  staffLoanCents: number;
  otherDeductionsCents: number;
  totalDeductionsCents: number;
  netCents: number;
  warnings: string[];
}

/**
 * Monthly APIT: tax on the annualised amount (monthly taxable × 12) using the cumulative annual
 * slabs, divided by 12 and rounded to the cent. This matches APIT Tax Table 1 for regular
 * monthly employment income.
 */
export function monthlyApit(monthlyTaxableCents: number, slabs: PayrollRules['apitSlabs']): number {
  if (monthlyTaxableCents <= 0) return 0;
  const annual = monthlyTaxableCents * 12;
  let lower = 0;
  let tax = 0;
  for (const slab of slabs) {
    const upper = slab.upToCents ?? Number.POSITIVE_INFINITY;
    if (annual > lower) tax += ((Math.min(annual, upper) - lower) * slab.ratePct) / 100;
    if (annual <= upper) break;
    lower = upper;
  }
  return roundHalfUp(tax / 12);
}

const prorate = (cents: number, days: number, of: number) => (days >= of ? cents : roundHalfUp((cents * days) / of));

/** Computes one employee's payslip. Pure and deterministic; every amount is integer cents. */
export function calculatePayslip(input: PayslipInput, rules: PayrollRules): PayslipFigures {
  const warnings: string[] = [];
  const days = Math.max(0, Math.min(input.payableDays, input.daysInMonth));
  const basicCents = prorate(input.basicCents, days, input.daysInMonth);
  const allowances = input.allowances.map((a) => ({ ...a, amountCents: prorate(a.amountCents, days, input.daysInMonth) }));

  // Overtime and no-pay use the full monthly rate.
  const overtimeCents = roundHalfUp((input.basicCents * rules.overtimeMultiplier * input.overtimeHours) / rules.overtimeHourlyDivisor);
  const epfLiableAllowancesFull = sumCents(input.allowances.filter((a) => a.epfLiable).map((a) => a.amountCents));
  const epfLiableBase = basicCents + sumCents(allowances.filter((a) => a.epfLiable).map((a) => a.amountCents));
  let noPayCents = roundHalfUp(((input.basicCents + epfLiableAllowancesFull) * input.noPayDays) / rules.noPayDivisor);
  if (noPayCents > epfLiableBase) {
    noPayCents = epfLiableBase;
    warnings.push('No-pay deduction capped at the month’s basic and EPF-liable allowances');
  }

  const earnings = input.adjustments.filter((a) => a.type === 'EARNING');
  const earningAdjustmentsCents = sumCents(earnings.map((a) => a.amountCents));
  const grossCents = basicCents + sumCents(allowances.map((a) => a.amountCents)) + overtimeCents + earningAdjustmentsCents - noPayCents;
  const epfLiableCents = Math.max(0, epfLiableBase + sumCents(earnings.filter((a) => a.epfLiable).map((a) => a.amountCents)) - noPayCents);

  const epfEmployeeCents = input.epfEligible ? percentOf(epfLiableCents, rules.epfEmployeePct) : 0;
  const epfEmployerCents = input.epfEligible ? percentOf(epfLiableCents, rules.epfEmployerPct) : 0;
  const etfCents = input.epfEligible ? percentOf(epfLiableCents, rules.etfEmployerPct) : 0;
  const apitCents = monthlyApit(grossCents, rules.apitSlabs);

  const deductions = [
    ...input.deductions.filter((d) => d.amountCents > 0),
    ...input.adjustments.filter((a) => a.type === 'DEDUCTION').map((a) => ({ name: a.label, amountCents: a.amountCents, kind: 'OTHER' as const })),
  ];
  const staffLoanCents = sumCents(deductions.filter((d) => d.kind === 'STAFF_LOAN').map((d) => d.amountCents));
  const otherDeductionsCents = sumCents(deductions.filter((d) => d.kind !== 'STAFF_LOAN').map((d) => d.amountCents));
  const totalDeductionsCents = epfEmployeeCents + apitCents + staffLoanCents + otherDeductionsCents;
  const netCents = grossCents - totalDeductionsCents;
  if (netCents < 0) warnings.push('Deductions exceed earnings: net pay is negative');

  return {
    basicCents,
    allowances,
    overtimeCents,
    noPayCents,
    earningAdjustmentsCents,
    grossCents,
    epfLiableCents,
    epfEmployeeCents,
    epfEmployerCents,
    etfCents,
    apitCents,
    deductions,
    staffLoanCents,
    otherDeductionsCents,
    totalDeductionsCents,
    netCents,
    warnings,
  };
}
