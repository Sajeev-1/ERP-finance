import { apiPost } from '@/lib/api/http';

export interface ProductSnapshot {
  code: string;
  name: string;
  loanType: string;
  interestMethod: 'FLAT' | 'REDUCING_BALANCE';
  annualInterestRate: number;
  repaymentFrequency: 'MONTHLY' | 'WEEKLY';
  penaltyRatePerMonth: number;
  graceDays: number;
  minGuarantors: number;
  requiresCollateral: boolean;
  requiredDocuments: string[];
}

export interface ScheduleRow {
  installmentNo: number;
  dueDate: string;
  openingBalanceCents: number;
  principalCents: number;
  interestCents: number;
  totalCents: number;
  closingBalanceCents: number;
}

export interface CalculationResult {
  rows: ScheduleRow[];
  installmentCents: number;
  totalInterestCents: number;
  totalPayableCents: number;
  firstDueDate: string;
  maturityDate: string;
  fees: { processingFeeCents: number; documentationFeeCents: number; totalFeesCents: number; netDisbursementCents: number };
  terms: { annualInterestRate: number; interestMethod: string; repaymentFrequency: string };
}

export const calculate = (body: { productId?: string; principalCents: number; tenure: number; annualInterestRate?: number; interestMethod?: string; repaymentFrequency?: string; disbursementDate?: string; firstDueDate?: string }) =>
  apiPost<CalculationResult>('/loans/calculator', body);

type UserRef = { _id: string; fullName: string } | null | undefined;

export interface LoanApplication {
  _id: string;
  applicationNumber: string;
  branchId: { _id: string; code: string; name?: string };
  customerId: { _id: string; customerNumber: string; fullName: string; nic?: string; mobile: string; type: string; status: string; monthlyIncomeCents?: number | null; kyc: { status: string; riskRating?: string } };
  customerName: string;
  customerNumber: string;
  productId: string;
  product: ProductSnapshot;
  requestedAmountCents: number;
  tenure: number;
  purpose: string;
  approvedAmountCents?: number | null;
  approvedTenure?: number | null;
  installmentCents: number;
  totalInterestCents: number;
  processingFeeCents: number;
  documentationFeeCents: number;
  guarantors: Array<{ customerId: string; customerNumber: string; name: string; relationship: string }>;
  collateral: Array<{ type: string; description: string; valueCents?: number | null; reference?: string }>;
  creditAssessment?: { monthlyIncomeCents: number; monthlyExpensesCents: number; existingObligationsCents: number; debtServiceRatio?: number; notes: string; assessedAt?: string } | null;
  loanOfficerId?: UserRef;
  status: string;
  approvalTier?: { name: string; maxAmountCents?: number | null; roleCodes: string[] } | null;
  submittedAt?: string | null;
  submittedBy?: UserRef;
  reviewerId?: UserRef;
  recommendedAt?: string | null;
  recommendedBy?: UserRef;
  approvedAt?: string | null;
  approvedBy?: UserRef;
  decidedAt?: string | null;
  decisionNotes: string;
  loanId?: string | null;
  disbursedAt?: string | null;
  createdBy?: UserRef;
  createdAt: string;
  history: Array<{ _id: string; action: string; fromStatus: string; toStatus: string; userName: string; roleCodes: string[]; comments: string; amountCents?: number; createdAt: string }>;
}

export interface LoanInstallment {
  _id: string;
  installmentNo: number;
  dueDate: string;
  principalDueCents: number;
  interestDueCents: number;
  penaltyChargedCents: number;
  principalPaidCents: number;
  interestPaidCents: number;
  penaltyPaidCents: number;
  status: string;
  paidAt?: string | null;
}

export interface Loan {
  _id: string;
  loanNumber: string;
  applicationId: { _id: string; applicationNumber: string; purpose: string; guarantors: LoanApplication['guarantors']; collateral: LoanApplication['collateral'] } | string;
  customerId: { _id: string; customerNumber: string; fullName: string; nic?: string; mobile: string; address?: { line1: string; city: string; district: string } } | string;
  customerName: string;
  customerNumber: string;
  branchId: { _id: string; code: string; name?: string };
  product: ProductSnapshot;
  loanOfficerId?: UserRef;
  collectionOfficerId?: UserRef;
  principalCents: number;
  tenure: number;
  installmentCents: number;
  totalInterestCents: number;
  totalPayableCents: number;
  processingFeeCents: number;
  documentationFeeCents: number;
  netDisbursedCents: number;
  disbursementDate: string;
  firstDueDate: string;
  maturityDate: string;
  principalPaidCents: number;
  interestPaidCents: number;
  penaltyPaidCents: number;
  penaltyChargedCents: number;
  totalPaidCents: number;
  principalOutstandingCents: number;
  interestOutstandingCents: number;
  penaltyOutstandingCents: number;
  totalOutstandingCents: number;
  overdueInstallments: number;
  arrearsAmountCents: number;
  dpd: number;
  arrearsBucket: string;
  nextDueDate?: string | null;
  nextDueAmountCents: number;
  lastPaymentDate?: string | null;
  lastPaymentAmountCents: number;
  status: 'ACTIVE' | 'CLOSED';
  closedAt?: string | null;
  disbursement?: { _id: string; disbursementNumber: string; date: string; paymentMethod: string; reference: string; journalEntryId?: { _id: string; jvNumber: string } | null } | null;
}

export interface Receipt {
  _id: string;
  receiptNumber: string;
  loanId: string | { _id: string; loanNumber: string };
  loanNumber: string;
  customerId: { _id: string; fullName: string; customerNumber: string } | string;
  branchId: { _id: string; code: string; name?: string } | string;
  paymentDate: string;
  amountCents: number;
  principalCents: number;
  interestCents: number;
  penaltyCents: number;
  paymentMethod: string;
  cashAccountCode: string;
  reference: string;
  notes: string;
  allocations?: Array<{ installmentNo: number; principalCents: number; interestCents: number; penaltyCents: number }>;
  journalEntryId?: { _id: string; jvNumber: string } | string | null;
  status: 'POSTED' | 'REVERSED';
  reversedAt?: string | null;
  reversedBy?: UserRef;
  reversalReason?: string;
  createdBy?: UserRef;
  createdAt: string;
}

export const refName = (r: UserRef | string) => (r && typeof r === 'object' ? r.fullName : '—');
export const idOf = (r: { _id: string } | string | null | undefined) => (r && typeof r === 'object' ? r._id : (r ?? ''));
