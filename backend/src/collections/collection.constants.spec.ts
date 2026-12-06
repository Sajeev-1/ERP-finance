import { parseDateOnly } from '../common/utils/dates.js';
import { evaluatePromise } from './collection.constants.js';

describe('evaluatePromise', () => {
  const promise = { amountCents: 10_000, promisedDate: parseDateOnly('2026-06-10') };
  it('is kept once enough has been paid', () => {
    expect(evaluatePromise(promise, 10_000, parseDateOnly('2026-06-05'))).toBe('KEPT');
  });
  it('stays pending until the promised date passes', () => {
    expect(evaluatePromise(promise, 5_000, parseDateOnly('2026-06-10'))).toBe('PENDING');
    expect(evaluatePromise(promise, 5_000, parseDateOnly('2026-06-11'))).toBe('BROKEN');
  });
});
