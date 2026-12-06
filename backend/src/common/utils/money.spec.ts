import { percentOf, roundHalfUp, splitEvenly, toCents } from './money.js';

describe('money', () => {
  it('converts decimal strings and numbers to cents exactly', () => {
    expect(toCents('1,234.5')).toBe(123_450);
    expect(toCents('0.07')).toBe(7);
    expect(toCents(2.675)).toBe(268);
    expect(() => toCents('12.345')).toThrow();
  });
  it('rounds half up', () => {
    expect(roundHalfUp(0.5)).toBe(1);
    expect(roundHalfUp(-0.5)).toBe(-1);
    expect(roundHalfUp(1.4999)).toBe(1);
  });
  it('splits evenly with the remainder on the last part', () => {
    expect(splitEvenly(100, 3)).toEqual([33, 33, 34]);
  });
  it('computes percentages', () => {
    expect(percentOf(10_000_000, 2.5)).toBe(250_000);
  });
});
