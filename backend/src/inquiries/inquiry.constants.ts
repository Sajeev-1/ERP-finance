export const INQUIRY_SOURCES = ['WALK_IN', 'PHONE', 'WEBSITE', 'REFERRAL', 'SOCIAL_MEDIA', 'FIELD_VISIT', 'OTHER'] as const;
export const INQUIRY_STATUSES = ['NEW', 'CONTACTED', 'FOLLOW_UP', 'CONVERTED', 'CLOSED'] as const;
export type InquiryStatus = (typeof INQUIRY_STATUSES)[number];
export const INQUIRY_TYPES = ['LOAN', 'LEASING', 'GOLD_LOAN', 'DEPOSIT', 'GENERAL'] as const;
/** Allowed manual status transitions (CONVERTED is only reached through conversion). */
export const INQUIRY_TRANSITIONS: Record<InquiryStatus, InquiryStatus[]> = {
  NEW: ['CONTACTED', 'FOLLOW_UP', 'CLOSED'],
  CONTACTED: ['FOLLOW_UP', 'CLOSED'],
  FOLLOW_UP: ['CONTACTED', 'CLOSED'],
  CONVERTED: [],
  CLOSED: ['FOLLOW_UP'],
};
