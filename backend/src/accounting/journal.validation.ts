import { BadRequestException } from '@nestjs/common';

export interface LineAmounts {
  debitCents: number;
  creditCents: number;
}

/**
 * Double-entry rules: at least two lines, each line is either a debit or a
 * credit (positive integer cents, never both), and debits equal credits.
 */
export function validateJournalLines(lines: LineAmounts[]): { totalDebitCents: number; totalCreditCents: number } {
  if (lines.length < 2) throw new BadRequestException('A journal entry needs at least two lines');
  let totalDebitCents = 0;
  let totalCreditCents = 0;
  lines.forEach((line, i) => {
    const { debitCents: dr, creditCents: cr } = line;
    if (!Number.isInteger(dr) || !Number.isInteger(cr) || dr < 0 || cr < 0) {
      throw new BadRequestException(`Line ${i + 1}: amounts must be non-negative integer cents`);
    }
    if ((dr > 0 && cr > 0) || (dr === 0 && cr === 0)) {
      throw new BadRequestException(`Line ${i + 1}: enter either a debit or a credit amount`);
    }
    totalDebitCents += dr;
    totalCreditCents += cr;
  });
  if (totalDebitCents !== totalCreditCents) {
    throw new BadRequestException({
      message: `Journal is out of balance: debits ${totalDebitCents} ≠ credits ${totalCreditCents} (cents)`,
      code: 'JOURNAL_UNBALANCED',
    });
  }
  return { totalDebitCents, totalCreditCents };
}
