export type AllocationComponent = 'PENALTY' | 'INTEREST' | 'PRINCIPAL';

export interface ArrearsBucket {
  code: string;
  label: string;
  minDpd: number;
  /** Inclusive upper bound; null = open-ended. */
  maxDpd: number | null;
}

export interface SystemSettings {
  company: {
    name: string;
    legalName: string;
    registrationNo: string;
    address: string;
    phone: string;
    email: string;
    website: string;
    receiptFooter: string;
  };
  locale: {
    currency: 'LKR';
    timezone: string;
    dateFormat: string;
    /** 4 = April (Sri Lankan fiscal year April–March). */
    fiscalYearStartMonth: number;
  };
  lending: {
    repaymentAllocationOrder: AllocationComponent[];
    defaultGraceDays: number;
    arrearsBuckets: ArrearsBucket[];
    /** Days past due at which a loan is classified non-performing. */
    nplThresholdDpd: number;
    requireVerifiedKycForSubmission: boolean;
  };
  kyc: {
    requiredDocuments: { INDIVIDUAL: string[]; CORPORATE: string[] };
  };
  /** Default GL account codes used by automatic postings (overridable per product). */
  glMapping: {
    loanPrincipal: string;
    interestIncome: string;
    penaltyIncome: string;
    processingFeeIncome: string;
    documentationFeeIncome: string;
    defaultCash: string;
    retainedEarnings: string;
  };
  security: {
    passwordMinLength: number;
    maxFailedLogins: number;
    lockoutMinutes: number;
  };
  hr: {
    /** Days of the week that are not working days (0 = Sunday … 6 = Saturday). */
    weeklyOffDays: number[];
    /** Public / mercantile holidays (yyyy-MM-dd). Excluded from leave day counts. */
    holidays: Array<{ date: string; name: string }>;
    /** Leave year is the calendar year. daysPerYear 0 = no fixed entitlement (e.g. no-pay leave). */
    leaveTypes: Array<{ code: string; label: string; daysPerYear: number; paid: boolean }>;
  };
  payroll: {
    epfEmployeePct: number;
    epfEmployerPct: number;
    etfEmployerPct: number;
    /** Hourly rate = monthly basic ÷ this divisor (240 under the Shop and Office Employees Act). */
    overtimeHourlyDivisor: number;
    overtimeMultiplier: number;
    /** No-pay deduction per day = (basic + EPF-liable allowances) ÷ this divisor. */
    noPayDivisor: number;
    /**
     * APIT (PAYE) annual slabs with cumulative upper bounds in cents; the last slab has
     * upToCents = null. Monthly tax = annual tax on (monthly taxable × 12) ÷ 12.
     */
    apitSlabs: Array<{ upToCents: number | null; ratePct: number }>;
    gl: {
      salaryExpense: string;
      epfEmployerExpense: string;
      etfExpense: string;
      epfPayable: string;
      etfPayable: string;
      apitPayable: string;
      salariesPayable: string;
      staffLoans: string;
      otherDeductionsPayable: string;
    };
  };
}

const LKR = (rupees: number) => rupees * 100;

export const DEFAULT_SETTINGS: SystemSettings = {
  company: {
    name: 'Finance Company',
    legalName: 'Finance Company PLC',
    registrationNo: '',
    address: 'Colombo, Sri Lanka',
    phone: '',
    email: '',
    website: '',
    receiptFooter: 'Thank you for your payment. Please retain this receipt for your records.',
  },
  locale: {
    currency: 'LKR',
    timezone: 'Asia/Colombo',
    dateFormat: 'dd/MM/yyyy',
    fiscalYearStartMonth: 4,
  },
  lending: {
    repaymentAllocationOrder: ['PENALTY', 'INTEREST', 'PRINCIPAL'],
    defaultGraceDays: 3,
    arrearsBuckets: [
      { code: 'CURRENT', label: 'Current', minDpd: 0, maxDpd: 0 },
      { code: 'DPD_1_30', label: '1–30 days', minDpd: 1, maxDpd: 30 },
      { code: 'DPD_31_60', label: '31–60 days', minDpd: 31, maxDpd: 60 },
      { code: 'DPD_61_90', label: '61–90 days', minDpd: 61, maxDpd: 90 },
      { code: 'DPD_90_PLUS', label: '90+ days (NPL)', minDpd: 91, maxDpd: null },
    ],
    nplThresholdDpd: 90,
    requireVerifiedKycForSubmission: true,
  },
  kyc: {
    requiredDocuments: {
      INDIVIDUAL: ['NIC_FRONT', 'NIC_BACK', 'PROOF_OF_ADDRESS'],
      CORPORATE: ['BUSINESS_REGISTRATION', 'PROOF_OF_ADDRESS'],
    },
  },
  glMapping: {
    loanPrincipal: '1210',
    interestIncome: '4100',
    penaltyIncome: '4300',
    processingFeeIncome: '4210',
    documentationFeeIncome: '4220',
    defaultCash: '1110',
    retainedEarnings: '3200',
  },
  security: {
    passwordMinLength: 10,
    maxFailedLogins: 5,
    lockoutMinutes: 15,
  },
  hr: {
    weeklyOffDays: [0],
    holidays: [],
    leaveTypes: [
      { code: 'ANNUAL', label: 'Annual leave', daysPerYear: 14, paid: true },
      { code: 'CASUAL', label: 'Casual leave', daysPerYear: 7, paid: true },
      { code: 'MEDICAL', label: 'Medical leave', daysPerYear: 7, paid: true },
      { code: 'NO_PAY', label: 'No-pay leave', daysPerYear: 0, paid: false },
    ],
  },
  payroll: {
    epfEmployeePct: 8,
    epfEmployerPct: 12,
    etfEmployerPct: 3,
    overtimeHourlyDivisor: 240,
    overtimeMultiplier: 1.5,
    noPayDivisor: 30,
    // Sri Lanka APIT for residents from 1 April 2025 (relief LKR 1.8M a year). Verify against the
    // current Inland Revenue tables before use; the finance team can edit these in settings.
    apitSlabs: [
      { upToCents: LKR(1_800_000), ratePct: 0 },
      { upToCents: LKR(2_800_000), ratePct: 6 },
      { upToCents: LKR(3_300_000), ratePct: 18 },
      { upToCents: LKR(3_800_000), ratePct: 24 },
      { upToCents: LKR(4_300_000), ratePct: 30 },
      { upToCents: null, ratePct: 36 },
    ],
    gl: {
      salaryExpense: '5210',
      epfEmployerExpense: '5220',
      etfExpense: '5230',
      epfPayable: '2410',
      etfPayable: '2420',
      apitPayable: '2430',
      salariesPayable: '2340',
      staffLoans: '1310',
      otherDeductionsPayable: '2350',
    },
  },
};

export type SettingsSection = keyof SystemSettings;
export const EDITABLE_SECTIONS: SettingsSection[] = ['company', 'lending', 'kyc', 'glMapping', 'security', 'hr', 'payroll'];
