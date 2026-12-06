import { validateJournalLines } from './journal.validation.js';

describe('validateJournalLines', () => {
  it('accepts a balanced entry', () => {
    expect(validateJournalLines([{ debitCents: 500, creditCents: 0 }, { debitCents: 0, creditCents: 500 }])).toEqual({ totalDebitCents: 500, totalCreditCents: 500 });
  });
  it('rejects unbalanced, one-line, two-sided and empty lines', () => {
    expect(() => validateJournalLines([{ debitCents: 500, creditCents: 0 }, { debitCents: 0, creditCents: 400 }])).toThrow(/out of balance/);
    expect(() => validateJournalLines([{ debitCents: 500, creditCents: 0 }])).toThrow(/two lines/);
    expect(() => validateJournalLines([{ debitCents: 5, creditCents: 5 }, { debitCents: 0, creditCents: 0 }])).toThrow(/either a debit or a credit/);
    expect(() => validateJournalLines([{ debitCents: 1.5, creditCents: 0 }, { debitCents: 0, creditCents: 1.5 }])).toThrow(/integer/);
  });
});
