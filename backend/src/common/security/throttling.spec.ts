import { describe, expect, it } from 'vitest';
import { credentialTracker } from './throttling.js';

describe('credentialTracker', () => {
  it('keys sign-in attempts by IP and normalised e-mail', () => {
    const a = credentialTracker({ ip: '203.0.113.7', body: { email: ' Teller@Branch.lk ' }, headers: {} });
    const b = credentialTracker({ ip: '203.0.113.7', body: { email: 'teller@branch.lk' }, headers: {} });
    const other = credentialTracker({ ip: '203.0.113.7', body: { email: 'manager@branch.lk' }, headers: {} });
    expect(a).toBe(b);
    expect(other).not.toBe(a);
  });

  it('uses a hash of the bearer token for signed-in routes, never the token itself', () => {
    const key = credentialTracker({ ip: '203.0.113.7', headers: { authorization: 'Bearer secret.token.value' } });
    expect(key).not.toContain('secret');
    expect(key.startsWith('203.0.113.7|')).toBe(true);
  });

  it('ignores a non-string e-mail', () => {
    expect(credentialTracker({ ip: '203.0.113.7', body: { email: { $gt: '' } }, headers: {} })).toBe('203.0.113.7|');
  });
});
