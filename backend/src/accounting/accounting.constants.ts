export const ACCOUNT_TYPES = ['ASSET', 'LIABILITY', 'EQUITY', 'INCOME', 'EXPENSE'] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number];
/** Debit-normal accounts grow with debits; the rest grow with credits. */
export const DEBIT_NORMAL: AccountType[] = ['ASSET', 'EXPENSE'];

export const JOURNAL_SOURCES = ['MANUAL', 'DISBURSEMENT', 'REPAYMENT', 'REPAYMENT_REVERSAL', 'REVERSAL', 'SYSTEM', 'PAYROLL', 'PAYROLL_PAYMENT'] as const;
export type JournalSource = (typeof JOURNAL_SOURCES)[number];
export const JOURNAL_STATUSES = ['DRAFT', 'PENDING_APPROVAL', 'POSTED', 'REJECTED', 'REVERSED'] as const;
export type JournalStatus = (typeof JOURNAL_STATUSES)[number];
/** Entries that affect balances. A REVERSED entry still counts; its reversal offsets it. */
export const LEDGER_STATUSES: JournalStatus[] = ['POSTED', 'REVERSED'];
