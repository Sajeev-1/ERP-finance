import type { AccountType } from './accounting.constants.js';

export interface ChartSeed {
  code: string;
  name: string;
  type: AccountType;
  parent?: string;
  isGroup?: boolean;
  isCashOrBank?: boolean;
}

/**
 * Default chart of accounts for a Sri Lankan licensed finance company
 * (simplified). Codes referenced by settings.glMapping must exist here.
 */
export const DEFAULT_CHART: ChartSeed[] = [
  { code: '1000', name: 'Assets', type: 'ASSET', isGroup: true },
  { code: '1100', name: 'Cash and Cash Equivalents', type: 'ASSET', parent: '1000', isGroup: true },
  { code: '1110', name: 'Cash in Hand', type: 'ASSET', parent: '1100', isCashOrBank: true },
  { code: '1120', name: 'Bank — Current Account', type: 'ASSET', parent: '1100', isCashOrBank: true },
  { code: '1130', name: 'Bank — Savings Account', type: 'ASSET', parent: '1100', isCashOrBank: true },
  { code: '1200', name: 'Loans and Advances', type: 'ASSET', parent: '1000', isGroup: true },
  { code: '1210', name: 'Loans Receivable — Principal', type: 'ASSET', parent: '1200' },
  { code: '1220', name: 'Interest Receivable', type: 'ASSET', parent: '1200' },
  { code: '1230', name: 'Penalty Interest Receivable', type: 'ASSET', parent: '1200' },
  { code: '1290', name: 'Allowance for Impairment Losses', type: 'ASSET', parent: '1200' },
  { code: '1300', name: 'Other Receivables', type: 'ASSET', parent: '1000', isGroup: true },
  { code: '1310', name: 'Staff Loans', type: 'ASSET', parent: '1300' },
  { code: '1320', name: 'Prepayments and Deposits', type: 'ASSET', parent: '1300' },
  { code: '1500', name: 'Property, Plant and Equipment', type: 'ASSET', parent: '1000', isGroup: true },
  { code: '1510', name: 'Furniture and Fittings', type: 'ASSET', parent: '1500' },
  { code: '1520', name: 'Office Equipment', type: 'ASSET', parent: '1500' },
  { code: '1530', name: 'Motor Vehicles', type: 'ASSET', parent: '1500' },
  { code: '1590', name: 'Accumulated Depreciation', type: 'ASSET', parent: '1500' },

  { code: '2000', name: 'Liabilities', type: 'LIABILITY', isGroup: true },
  { code: '2100', name: 'Customer Deposits', type: 'LIABILITY', parent: '2000', isGroup: true },
  { code: '2110', name: 'Fixed Deposits', type: 'LIABILITY', parent: '2100' },
  { code: '2120', name: 'Savings Deposits', type: 'LIABILITY', parent: '2100' },
  { code: '2200', name: 'Borrowings', type: 'LIABILITY', parent: '2000', isGroup: true },
  { code: '2210', name: 'Bank Loans', type: 'LIABILITY', parent: '2200' },
  { code: '2300', name: 'Payables and Accruals', type: 'LIABILITY', parent: '2000', isGroup: true },
  { code: '2310', name: 'Accounts Payable', type: 'LIABILITY', parent: '2300' },
  { code: '2320', name: 'Accrued Expenses', type: 'LIABILITY', parent: '2300' },
  { code: '2330', name: 'Customer Advances / Unidentified Receipts', type: 'LIABILITY', parent: '2300' },
  { code: '2340', name: 'Salaries Payable', type: 'LIABILITY', parent: '2300' },
  { code: '2350', name: 'Payroll Deductions Payable', type: 'LIABILITY', parent: '2300' },
  { code: '2400', name: 'Statutory Liabilities', type: 'LIABILITY', parent: '2000', isGroup: true },
  { code: '2410', name: 'EPF Payable', type: 'LIABILITY', parent: '2400' },
  { code: '2420', name: 'ETF Payable', type: 'LIABILITY', parent: '2400' },
  { code: '2430', name: 'APIT Payable', type: 'LIABILITY', parent: '2400' },
  { code: '2440', name: 'VAT on Financial Services Payable', type: 'LIABILITY', parent: '2400' },
  { code: '2450', name: 'Income Tax Payable', type: 'LIABILITY', parent: '2400' },

  { code: '3000', name: 'Equity', type: 'EQUITY', isGroup: true },
  { code: '3100', name: 'Stated Capital', type: 'EQUITY', parent: '3000' },
  { code: '3200', name: 'Retained Earnings', type: 'EQUITY', parent: '3000' },
  { code: '3300', name: 'Statutory Reserve Fund', type: 'EQUITY', parent: '3000' },

  { code: '4000', name: 'Income', type: 'INCOME', isGroup: true },
  { code: '4100', name: 'Interest Income — Loans', type: 'INCOME', parent: '4000' },
  { code: '4200', name: 'Fee and Commission Income', type: 'INCOME', parent: '4000', isGroup: true },
  { code: '4210', name: 'Loan Processing Fees', type: 'INCOME', parent: '4200' },
  { code: '4220', name: 'Documentation Charges', type: 'INCOME', parent: '4200' },
  { code: '4300', name: 'Penalty / Default Interest Income', type: 'INCOME', parent: '4000' },
  { code: '4900', name: 'Other Operating Income', type: 'INCOME', parent: '4000' },

  { code: '5000', name: 'Expenses', type: 'EXPENSE', isGroup: true },
  { code: '5100', name: 'Interest Expense', type: 'EXPENSE', parent: '5000' },
  { code: '5200', name: 'Personnel Expenses', type: 'EXPENSE', parent: '5000', isGroup: true },
  { code: '5210', name: 'Salaries and Wages', type: 'EXPENSE', parent: '5200' },
  { code: '5220', name: 'EPF — Employer Contribution', type: 'EXPENSE', parent: '5200' },
  { code: '5230', name: 'ETF Contribution', type: 'EXPENSE', parent: '5200' },
  { code: '5300', name: 'Administrative Expenses', type: 'EXPENSE', parent: '5000', isGroup: true },
  { code: '5310', name: 'Rent', type: 'EXPENSE', parent: '5300' },
  { code: '5320', name: 'Utilities', type: 'EXPENSE', parent: '5300' },
  { code: '5330', name: 'Printing and Stationery', type: 'EXPENSE', parent: '5300' },
  { code: '5340', name: 'Depreciation', type: 'EXPENSE', parent: '5300' },
  { code: '5350', name: 'Communication', type: 'EXPENSE', parent: '5300' },
  { code: '5400', name: 'Impairment Charges on Loans', type: 'EXPENSE', parent: '5000' },
  { code: '5500', name: 'Taxes on Financial Services', type: 'EXPENSE', parent: '5000' },
];
