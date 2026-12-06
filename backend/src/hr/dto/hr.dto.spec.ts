import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { BankDto } from './hr.dto.js';

const errorsFor = (body: object) => validateSync(plainToInstance(BankDto, body)).map((e) => e.property);

describe('BankDto', () => {
  it('accepts blank bank details, which is how a form without an account submits', () => {
    expect(errorsFor({ bankName: '', branchName: '', accountNumber: '', accountName: '' })).toEqual([]);
  });

  it('accepts a valid account number, trimmed', () => {
    const dto = plainToInstance(BankDto, { accountNumber: ' 0081-234567 ' });
    expect(validateSync(dto)).toEqual([]);
    expect(dto.accountNumber).toBe('0081-234567');
  });

  it('rejects letters and too-short numbers', () => {
    expect(errorsFor({ accountNumber: 'ACC123' })).toEqual(['accountNumber']);
    expect(errorsFor({ accountNumber: '12' })).toEqual(['accountNumber']);
  });
});
