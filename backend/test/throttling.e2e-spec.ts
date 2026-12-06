import { API, createTestApp, type TestContext } from './support/test-app.js';

describe('Rate limiting (e2e)', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestApp({ RATE_LIMIT_ENABLED: 'true' });
  }, 120_000);

  afterAll(async () => {
    await ctx?.close();
  });

  const attempt = (email: string) => ctx.http().post(`${API}/auth/login`).send({ email, password: 'Wrong-Password-1!' });

  it('throttles repeated sign-in attempts for one account', async () => {
    for (let i = 0; i < 10; i++) expect((await attempt('target@test.lk')).status).toBe(401);
    expect((await attempt('target@test.lk')).status).toBe(429);
    expect((await attempt('TARGET@test.lk')).status).toBe(429);
  });

  it('does not lock out other staff signing in from the same IP', async () => {
    for (const n of [1, 2, 3, 4, 5]) expect((await attempt(`colleague${n}@test.lk`)).status).toBe(401);
  });

  it('allows frequent session refreshes (page loads, new tabs) from one IP', async () => {
    for (let i = 0; i < 40; i++) {
      const res = await ctx.http().post(`${API}/auth/refresh`).set('X-Requested-With', 'XMLHttpRequest');
      expect(res.status).toBe(401);
    }
  });
});
