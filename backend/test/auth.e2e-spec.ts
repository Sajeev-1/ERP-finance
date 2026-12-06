import { ADMIN, API, auth, createStaff, createTestApp, extractCookie, login, loginReady, type Session, type TestContext } from './support/test-app.js';

describe('Auth, RBAC and branch scoping (e2e)', () => {
  let ctx: TestContext;
  let admin: Session;

  beforeAll(async () => {
    ctx = await createTestApp();
  }, 120_000);

  afterAll(async () => {
    await ctx?.close();
  });

  it('reports health without authentication', async () => {
    const res = await ctx.http().get(`${API}/health`);
    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ status: 'ok', database: 'up' });
  });

  it('marks API responses as non-cacheable', async () => {
    const ok = await ctx.http().get(`${API}/health`);
    const denied = await ctx.http().get(`${API}/users`);
    for (const res of [ok, denied]) expect(res.headers['cache-control']).toBe('no-store');
  });

  it('rejects unauthenticated access with 401', async () => {
    const res = await ctx.http().get(`${API}/users`);
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('UNAUTHENTICATED');
  });

  it('rejects bad credentials with a generic message', async () => {
    const unknown = await ctx.http().post(`${API}/auth/login`).send({ email: 'nobody@test.lk', password: 'x' });
    const wrong = await ctx.http().post(`${API}/auth/login`).send({ email: ADMIN.email, password: 'wrong' });
    expect(unknown.status).toBe(401);
    expect(wrong.status).toBe(401);
    expect(unknown.body.message).toBe(wrong.body.message);
  });

  it('forces a password change on first login', async () => {
    const first = await login(ctx, ADMIN.email, ADMIN.password);
    expect(first.user.mustChangePassword).toBe(true);
    const blocked = await ctx.http().get(`${API}/users`).set(auth(first));
    expect(blocked.status).toBe(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    const weak = await ctx
      .http()
      .post(`${API}/auth/change-password`)
      .set(auth(first))
      .send({ currentPassword: ADMIN.password, newPassword: 'password123' });
    expect(weak.status).toBe(400);
    expect(weak.body.code).toBe('WEAK_PASSWORD');

    admin = await loginReady(ctx, ADMIN.email, ADMIN.password);
    expect(admin.user.mustChangePassword).toBe(false);
    const ok = await ctx.http().get(`${API}/users`).set(auth(admin));
    expect(ok.status).toBe(200);
    expect(ok.body.meta.total).toBe(1);
    expect(ok.body.data[0].passwordHash).toBeUndefined();
  });

  it('rotates refresh tokens and revokes the family on reuse', async () => {
    const noHeader = await ctx.http().post(`${API}/auth/refresh`).set('Cookie', admin.cookie);
    expect(noHeader.status).toBe(403);

    const rotated = await ctx
      .http()
      .post(`${API}/auth/refresh`)
      .set('Cookie', admin.cookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(rotated.status).toBe(200);
    const newCookie = extractCookie(rotated.headers['set-cookie']);
    expect(newCookie).not.toBe(admin.cookie);

    // Replaying the old (already used) token = theft → whole family revoked.
    const replay = await ctx
      .http()
      .post(`${API}/auth/refresh`)
      .set('Cookie', admin.cookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(replay.status).toBe(401);
    expect(replay.body.code).toBe('SESSION_REVOKED');

    const familyGone = await ctx
      .http()
      .post(`${API}/auth/refresh`)
      .set('Cookie', newCookie)
      .set('X-Requested-With', 'XMLHttpRequest');
    expect(familyGone.status).toBe(401);

    admin = await login(ctx, ADMIN.email, 'Str0ng!Password#1');
  });

  it('locks an account after repeated failures', async () => {
    const branches = await ctx.http().get(`${API}/branches`).set(auth(admin));
    const branchId = branches.body.data[0]._id as string;
    await createStaff(ctx, admin, { email: 'locked@test.lk', roleCodes: ['CASHIER'], branchId });
    for (let i = 0; i < 4; i++) {
      const r = await ctx.http().post(`${API}/auth/login`).send({ email: 'locked@test.lk', password: 'bad' });
      expect(r.status).toBe(401);
      expect(r.body.code).toBe('INVALID_CREDENTIALS');
    }
    const fifth = await ctx.http().post(`${API}/auth/login`).send({ email: 'locked@test.lk', password: 'bad' });
    expect(fifth.body.code).toBe('ACCOUNT_LOCKED');
    const correct = await ctx.http().post(`${API}/auth/login`).send({ email: 'locked@test.lk', password: 'Str0ng!Password#1' });
    expect(correct.status).toBe(401);
    expect(correct.body.code).toBe('ACCOUNT_LOCKED');
  });

  it('enforces permissions and branch scoping', async () => {
    const created = await ctx
      .http()
      .post(`${API}/branches`)
      .set(auth(admin))
      .send({ code: 'KDY', name: 'Kandy', address: { line1: '1 Main St', city: 'Kandy', district: 'Kandy', province: 'Central' } });
    expect(created.status).toBe(201);

    const badProvince = await ctx
      .http()
      .post(`${API}/branches`)
      .set(auth(admin))
      .send({ code: 'GLE', name: 'Galle', address: { line1: 'x', city: 'Galle', district: 'Galle', province: 'Western' } });
    expect(badProvince.status).toBe(400);

    const kandyId = created.body.data._id as string;
    const cashier = await createStaff(ctx, admin, { email: 'cashier.kdy@test.lk', roleCodes: ['CASHIER'], branchId: kandyId });

    // Cashier has no users.read permission
    const users = await ctx.http().get(`${API}/users`).set(auth(cashier));
    expect(users.status).toBe(403);
    expect(users.body.code).toBe('PERMISSION_DENIED');

    // Cashier only sees their own branch
    const visible = await ctx.http().get(`${API}/branches/accessible`).set(auth(cashier));
    expect(visible.body.data.map((b: { code: string }) => b.code)).toEqual(['KDY']);

    // Cannot read another branch's detail
    const head = (await ctx.http().get(`${API}/branches`).set(auth(admin))).body.data.find((b: { code: string }) => b.code === 'HO');
    const cross = await ctx.http().get(`${API}/branches/${head._id}`).set(auth(cashier));
    expect(cross.status).toBe(403);
  });

  it('prevents privilege escalation through role assignment', async () => {
    const branches = await ctx.http().get(`${API}/branches`).set(auth(admin));
    const kandy = branches.body.data.find((b: { code: string }) => b.code === 'KDY');
    const manager = await createStaff(ctx, admin, { email: 'bm.kdy@test.lk', roleCodes: ['BRANCH_MANAGER'], branchId: kandy._id });
    const roles = (await ctx.http().get(`${API}/roles`).set(auth(admin))).body.data as Array<{ _id: string; code: string }>;
    // Branch managers lack users.manage altogether
    const res = await ctx
      .http()
      .post(`${API}/users`)
      .set(auth(manager))
      .send({ email: 'x@test.lk', fullName: 'X', roleIds: [roles.find((r) => r.code === 'SUPER_ADMIN')!._id], branchId: kandy._id });
    expect(res.status).toBe(403);
  });

  it('lets an admin re-save a seeded role with an unlimited approval limit', async () => {
    const roles = (await ctx.http().get(`${API}/roles`).set(auth(admin))).body.data as Array<{ _id: string; code: string; name: string; permissions: string[]; approvalLimitCents: number }>;
    const gm = roles.find((r) => r.code === 'GENERAL_MANAGER')!;
    expect(gm.approvalLimitCents).toBe(Number.MAX_SAFE_INTEGER);
    const res = await ctx.http().patch(`${API}/roles/${gm._id}`).set(auth(admin)).send({ name: gm.name, permissions: gm.permissions, approvalLimitCents: gm.approvalLimitCents });
    expect(res.status).toBe(200);
    expect(res.body.data.approvalLimitCents).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('records an audit trail of mutations', async () => {
    const logs = await ctx.http().get(`${API}/audit-logs?limit=100`).set(auth(admin));
    expect(logs.status).toBe(200);
    const actions = (logs.body.data as Array<{ action: string }>).map((l) => l.action);
    expect(actions).toEqual(expect.arrayContaining(['auth.login', 'branch.create', 'user.create', 'auth.change-password']));
    const failure = (logs.body.data as Array<{ action: string; outcome: string }>).find((l) => l.action === 'auth.login' && l.outcome === 'FAILURE');
    expect(failure).toBeDefined();
  });
});
