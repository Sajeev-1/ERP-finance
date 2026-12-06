/** Enumerations mirrored from the backend DTOs (labels only; the API validates). */
export const DOCUMENT_CATEGORIES = [
  'NIC_FRONT',
  'NIC_BACK',
  'PASSPORT',
  'DRIVING_LICENSE',
  'PROOF_OF_ADDRESS',
  'INCOME_PROOF',
  'BANK_STATEMENT',
  'BUSINESS_REGISTRATION',
  'COLLATERAL',
  'GUARANTOR_DOCUMENT',
  'LOAN_AGREEMENT',
  'PHOTO',
  'OTHER',
] as const;
export const CUSTOMER_TYPES = ['INDIVIDUAL', 'CORPORATE'] as const;
export const CUSTOMER_STATUSES = ['ACTIVE', 'INACTIVE', 'BLACKLISTED'] as const;
export const KYC_STATUSES = ['PENDING', 'SUBMITTED', 'VERIFIED', 'REJECTED'] as const;
export const RISK_RATINGS = ['LOW', 'MEDIUM', 'HIGH'] as const;
export const TITLES = ['Mr', 'Mrs', 'Ms', 'Miss', 'Dr', 'Rev', 'Prof'] as const;
export const GENDERS = ['MALE', 'FEMALE'] as const;
export const MARITAL_STATUSES = ['SINGLE', 'MARRIED', 'DIVORCED', 'WIDOWED'] as const;
export const LANGUAGES = ['SINHALA', 'TAMIL', 'ENGLISH'] as const;
export const INTERACTION_TYPES = ['CALL', 'VISIT', 'MEETING', 'EMAIL', 'SMS', 'NOTE'] as const;
export const INQUIRY_SOURCES = ['WALK_IN', 'PHONE', 'WEBSITE', 'REFERRAL', 'SOCIAL_MEDIA', 'FIELD_VISIT', 'OTHER'] as const;
export const INQUIRY_STATUSES = ['NEW', 'CONTACTED', 'FOLLOW_UP', 'CONVERTED', 'CLOSED'] as const;
export const INQUIRY_TYPES = ['LOAN', 'LEASING', 'GOLD_LOAN', 'DEPOSIT', 'GENERAL'] as const;
export const INQUIRY_TRANSITIONS: Record<string, string[]> = {
  NEW: ['CONTACTED', 'FOLLOW_UP', 'CLOSED'],
  CONTACTED: ['FOLLOW_UP', 'CLOSED'],
  FOLLOW_UP: ['CONTACTED', 'CLOSED'],
  CONVERTED: [],
  CLOSED: ['FOLLOW_UP'],
};
export const PAYMENT_METHODS = ['CASH', 'BANK_TRANSFER', 'CHEQUE', 'ONLINE'] as const;
export const COLLATERAL_TYPES = ['VEHICLE', 'PROPERTY', 'GOLD', 'FIXED_DEPOSIT', 'MACHINERY', 'OTHER'] as const;
export const APPLICATION_STATUSES = ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'RECOMMENDED', 'APPROVED', 'REJECTED', 'RETURNED', 'DISBURSED', 'CANCELLED'] as const;
export const COLLECTION_ACTION_TYPES = ['CALL', 'SMS', 'VISIT', 'LETTER', 'DEMAND_NOTICE', 'PROMISE_TO_PAY', 'NOTE'] as const;
export const COLLECTION_OUTCOMES = ['CONTACTED', 'NO_ANSWER', 'WRONG_NUMBER', 'PROMISED', 'REFUSED', 'DISPUTED', 'PAID', 'OTHER'] as const;
export const LOAN_TYPES = ['PERSONAL', 'BUSINESS', 'MICROFINANCE', 'VEHICLE', 'GOLD', 'HOUSING', 'OTHER'] as const;
export const ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'] as const;
