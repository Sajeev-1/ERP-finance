import { useQuery } from '@tanstack/react-query';
import { apiGet } from '@/lib/api/http';

export interface GlAccount {
  _id: string;
  code: string;
  name: string;
  type: 'ASSET' | 'LIABILITY' | 'EQUITY' | 'INCOME' | 'EXPENSE';
  parentId?: string | null;
  parentCode: string | null;
  isGroup: boolean;
  isCashOrBank: boolean;
  isSystem: boolean;
  isActive: boolean;
  description: string;
}

export function useAccounts(includeInactive = false) {
  return useQuery({ queryKey: ['accounting', 'accounts', includeInactive], queryFn: () => apiGet<GlAccount[]>('/accounting/accounts', { includeInactive }), staleTime: 60_000 });
}

export interface JournalLine {
  accountId: string;
  accountCode: string;
  accountName: string;
  accountType: string;
  debitCents: number;
  creditCents: number;
  description: string;
  branchId?: string;
}

type UserRef = { _id: string; fullName: string } | null | undefined;

export interface JournalEntry {
  _id: string;
  jvNumber: string;
  date: string;
  narration: string;
  source: string;
  sourceRef?: { type: string; id: string; number?: string } | null;
  status: string;
  branchId: { _id: string; code: string; name?: string } | string;
  lines: JournalLine[];
  totalDebitCents: number;
  totalCreditCents: number;
  createdBy?: UserRef;
  submittedBy?: UserRef;
  approvedBy?: UserRef;
  postedAt?: string | null;
  rejectionReason?: string;
  reversalOfId?: string | null;
  reversedById?: string | null;
  reversedAt?: string | null;
  fiscalPeriodId?: { name: string; status: string } | null;
  createdAt: string;
}

export interface BalanceRow {
  code: string;
  name: string;
  type: string;
  parentCode: string | null;
  debitCents: number;
  creditCents: number;
  balanceCents: number;
}
