import { maskNic, parseNic } from './nic.js';

describe('parseNic', () => {
  it('parses the old format and derives DOB and gender', () => {
    const info = parseNic('853400937v')!;
    expect(info).toMatchObject({ normalized: '853400937V', format: 'OLD', gender: 'MALE', birthYear: 1985 });
    expect(info.dateOfBirth?.toISOString().slice(0, 10)).toBe('1985-12-05');
  });
  it('parses the new format and female day codes', () => {
    const info = parseNic('198584000937')!;
    expect(info).toMatchObject({ format: 'NEW', gender: 'FEMALE' });
    expect(info.dateOfBirth?.toISOString().slice(0, 10)).toBe('1985-12-05');
  });
  it('treats day 60 as 29 Feb (invalid date in non-leap years) and day 61 as 1 Mar', () => {
    expect(parseNic('850600937V')!.dateOfBirth).toBeNull();
    expect(parseNic('850610937V')!.dateOfBirth?.toISOString().slice(0, 10)).toBe('1985-03-01');
    expect(parseNic('200006000937')!.dateOfBirth?.toISOString().slice(0, 10)).toBe('2000-02-29');
  });
  it('rejects malformed numbers and impossible day codes', () => {
    expect(parseNic('12345')).toBeNull();
    expect(parseNic('850000937V')).toBeNull();
    expect(parseNic('853670937V')).toBeNull();
    expect(parseNic('853400937Q')).toBeNull();
  });
  it('masks NICs', () => {
    expect(maskNic('853400937V')).toBe('******937V');
  });
});
