import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { describe, expect, it } from 'vitest';
import { CompanySettingsDto } from './settings.dto.js';

const company = (email: string) => ({ name: 'Finance Company', legalName: 'Finance Company PLC', email });
const errorsFor = (body: object) => validateSync(plainToInstance(CompanySettingsDto, body)).map((e) => e.property);

describe('CompanySettingsDto', () => {
  it('accepts an empty e-mail, which is the stored default', () => {
    expect(errorsFor(company(''))).toEqual([]);
  });

  it('accepts a valid e-mail, trimmed', () => {
    const dto = plainToInstance(CompanySettingsDto, company('  info@example.lk '));
    expect(validateSync(dto)).toEqual([]);
    expect(dto.email).toBe('info@example.lk');
  });

  it('rejects an invalid e-mail', () => {
    expect(errorsFor(company('not-an-email'))).toEqual(['email']);
  });
});
