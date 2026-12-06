import { useQuery } from '@tanstack/react-query';
import { apiGet, apiList } from '@/lib/api/http';
import { useCan } from '@/hooks/use-auth';
import type { BranchRef } from '@/types/api';

const LONG = 5 * 60_000;

export function useAccessibleBranches() {
  return useQuery({ queryKey: ['branches', 'accessible'], queryFn: () => apiGet<BranchRef[]>('/branches/accessible'), staleTime: LONG });
}

export interface UserLookup {
  _id: string;
  fullName: string;
  email: string;
  branchId: string;
}

/** Active users holding a permission (e.g. collection officers), optionally limited to a branch. */
export function useUserLookup(permission?: string, branchId?: string) {
  return useQuery({
    queryKey: ['users', 'lookup', permission, branchId],
    queryFn: () => apiGet<UserLookup[]>('/users/lookup', { permission, branchId }),
    staleTime: LONG,
  });
}

export interface ArrearsBucket {
  code: string;
  label: string;
  minDpd: number;
  maxDpd: number | null;
}

export interface PublicSettings {
  company: { name: string; legalName: string; registrationNo: string; address: string; phone: string; email: string; website: string; receiptFooter: string };
  locale: { currency: string; timezone: string; dateFormat: string; fiscalYearStartMonth: number };
  arrearsBuckets: ArrearsBucket[];
}

export function usePublicSettings() {
  return useQuery({ queryKey: ['settings', 'public'], queryFn: () => apiGet<PublicSettings>('/settings/public'), staleTime: LONG });
}

export function useReferenceData() {
  return useQuery({
    queryKey: ['settings', 'reference-data'],
    queryFn: () => apiGet<{ provinces: Record<string, string[]>; districts: string[] }>('/settings/reference-data'),
    staleTime: Infinity,
  });
}

export interface CashAccount {
  _id: string;
  code: string;
  name: string;
}

export function useCashAccounts() {
  return useQuery({ queryKey: ['accounting', 'cash-accounts'], queryFn: () => apiGet<CashAccount[]>('/accounting/cash-accounts'), staleTime: LONG });
}

export interface ProductOption {
  _id: string;
  code: string;
  name: string;
  interestMethod: 'FLAT' | 'REDUCING_BALANCE';
  annualInterestRate: number;
  repaymentFrequency: 'MONTHLY' | 'WEEKLY';
  minAmountCents: number;
  maxAmountCents: number;
  minTenure: number;
  maxTenure: number;
  minGuarantors: number;
  requiresCollateral: boolean;
  requiredDocuments: string[];
  isActive: boolean;
}

export function useActiveProducts() {
  // Roles without product access (e.g. cashiers) just get no options instead of a 403.
  const allowed = useCan('loanProducts.read');
  return useQuery({
    queryKey: ['loan-products', 'active'],
    enabled: allowed,
    queryFn: async () => (await apiList<ProductOption>('/loan-products', { activeOnly: true, limit: 200 })).items,
    staleTime: LONG,
  });
}
