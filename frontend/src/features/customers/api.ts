import type { Address } from '@/types/api';

export interface Customer {
  _id: string;
  customerNumber: string;
  type: 'INDIVIDUAL' | 'CORPORATE';
  branchId: { _id: string; code: string; name?: string } | string;
  fullName: string;
  nameWithInitials?: string | null;
  title?: string | null;
  nic?: string | null;
  nicMasked?: boolean;
  dateOfBirth?: string | null;
  gender?: string | null;
  maritalStatus?: string | null;
  nationality?: string | null;
  occupation?: string | null;
  employer?: string | null;
  monthlyIncomeCents?: number | null;
  businessRegNo?: string | null;
  dateOfIncorporation?: string | null;
  natureOfBusiness?: string | null;
  contactPerson?: { name: string; designation?: string; mobile?: string; email?: string } | null;
  mobile: string;
  phone?: string | null;
  email?: string | null;
  address: Address;
  preferredLanguage?: string | null;
  kyc: {
    status: string;
    riskRating?: string | null;
    isPep: boolean;
    submittedAt?: string | null;
    submittedBy?: { _id: string; fullName: string } | string | null;
    reviewedAt?: string | null;
    reviewedBy?: { _id: string; fullName: string } | string | null;
    remarks: string;
  };
  status: string;
  statusReason?: string;
  relationshipOfficerId?: { _id: string; fullName: string } | null;
  createdBy?: { _id: string; fullName: string } | string;
  createdAt: string;
}

export const branchOf = (b: Customer['branchId']) => (typeof b === 'string' ? { _id: b, code: '' } : b);
