import { describe, expect, it } from 'vitest';
import { formatDate, humanize } from './format';
import { centsToInput, parseMoneyToCents } from './money';
import { parseNic } from './nic';

describe('money', () => {
  it('parses user input into cents without float drift', () => {
    expect(parseMoneyToCents('1,234.5')).toBe(123_450);
    expect(parseMoneyToCents('LKR 0.07')).toBe(7);
    expect(parseMoneyToCents('12.345')).toBeNull();
    expect(parseMoneyToCents('abc')).toBeNull();
    expect(parseMoneyToCents('')).toBeNull();
  });
  it('formats cents for editing', () => {
    expect(centsToInput(123_450)).toBe('1234.50');
    expect(centsToInput(-5)).toBe('-0.05');
  });
});

describe('format', () => {
  it('formats date-only values without timezone shifts', () => {
    expect(formatDate('2026-03-31T00:00:00.000Z')).toBe('31/03/2026');
    expect(formatDate(null)).toBe('—');
  });
  it('humanizes codes', () => {
    expect(humanize('UNDER_REVIEW')).toBe('Under review');
  });
});

describe('nic', () => {
  it('mirrors the server NIC rules', () => {
    expect(parseNic('853400937v')).toMatchObject({ format: 'OLD', gender: 'MALE', dateOfBirth: '1985-12-05' });
    expect(parseNic('198584000937')).toMatchObject({ format: 'NEW', gender: 'FEMALE', dateOfBirth: '1985-12-05' });
    expect(parseNic('850610937V')?.dateOfBirth).toBe('1985-03-01');
    expect(parseNic('12345')).toBeNull();
  });
});
