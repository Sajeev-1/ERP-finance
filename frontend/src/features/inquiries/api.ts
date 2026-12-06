import { apiGet } from '@/lib/api/http';

export interface Inquiry {
  _id: string;
  inquiryNumber: string;
  branchId: { _id: string; code: string; name?: string } | string;
  source: string;
  inquiryType: string;
  name: string;
  mobile: string;
  email?: string | null;
  nic?: string | null;
  city?: string | null;
  productId?: { _id: string; name: string } | string | null;
  requestedAmountCents?: number | null;
  requestedTenureMonths?: number | null;
  notes: string;
  status: string;
  closeReason?: string;
  assignedTo?: { _id: string; fullName: string } | null;
  nextFollowUpDate?: string | null;
  followUps: Array<{ note: string; statusAfter?: string; nextFollowUpDate?: string | null; byName: string; createdAt?: string; at?: string }>;
  customerId?: { _id: string; customerNumber: string; fullName: string } | string | null;
  convertedAt?: string | null;
  createdAt: string;
}

export const getInquiry = (id: string) => apiGet<Inquiry>(`/inquiries/${id}`);
