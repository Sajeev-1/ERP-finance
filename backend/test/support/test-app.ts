import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import request from 'supertest';

export const ADMIN = { email: 'admin@test.lk', password: 'Initial#Pass2026', fullName: 'Test Admin' };
export const STRONG_PASSWORD = 'Str0ng!Password#1';

export interface TestContext {
  app: INestApplication;
  http: () => ReturnType<typeof request>;
  close: () => Promise<void>;
}

/**
 * Boots the full application against an in-memory MongoDB replica set
 * (transactions supported) with the production HTTP pipeline.
 */
export async function createTestApp(envOverrides: Record<string, string> = {}): Promise<TestContext> {
  const replSet = await MongoMemoryReplSet.create({ replSet: { count: 1, storageEngine: 'wiredTiger' } });
  Object.assign(process.env, {
    NODE_ENV: 'test',
    MONGODB_URI: replSet.getUri(),
    MONGODB_DB_NAME: 'ER-ask',
    JWT_ACCESS_SECRET: 'e2e-access-secret-that-is-long-enough-1234567890',
    JWT_ACCESS_TTL: '15m',
    LOG_LEVEL: 'silent',
    SWAGGER_ENABLED: 'false',
    RATE_LIMIT_ENABLED: 'false',
    REFRESH_REUSE_GRACE_MS: '0',
    UPLOAD_DIR: mkdtempSync(join(tmpdir(), 'erp-uploads-')),
    ...envOverrides,
  });

  // Imported after the environment is prepared: ConfigModule validates at import time.
  const { AppModule } = await import('../../src/app.module.js');
  const { configureApp } = await import('../../src/bootstrap.js');
  const { SeedService } = await import('../../src/seed/seed.service.js');

  const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  await app.get(SeedService).run(ADMIN);

  const server = app.getHttpServer();
  return {
    app,
    http: () => request(server),
    close: async () => {
      await app.close();
      await replSet.stop();
    },
  };
}

export const API = '/api/v1';

export interface Session {
  token: string;
  cookie: string;
  user: { id: string; permissions: string[]; mustChangePassword: boolean; branch: { _id: string } };
}

export async function login(ctx: TestContext, email: string, password: string): Promise<Session> {
  const res = await ctx.http().post(`${API}/auth/login`).send({ email, password });
  if (res.status !== 200) throw new Error(`login failed ${res.status}: ${JSON.stringify(res.body)}`);
  const cookie = extractCookie(res.headers['set-cookie']);
  return { token: res.body.data.accessToken, cookie, user: res.body.data.user };
}

export function extractCookie(header: string | string[] | undefined): string {
  const list = Array.isArray(header) ? header : header ? [header] : [];
  const found = list.find((c) => c.startsWith('erp_rt='));
  if (!found) throw new Error('refresh cookie not set');
  return found.split(';')[0];
}

/** Logs in and completes the mandatory first-login password change. */
export async function loginReady(ctx: TestContext, email: string, password: string, newPassword = STRONG_PASSWORD): Promise<Session> {
  const first = await login(ctx, email, password);
  if (!first.user.mustChangePassword) return first;
  const res = await ctx
    .http()
    .post(`${API}/auth/change-password`)
    .set('Authorization', `Bearer ${first.token}`)
    .send({ currentPassword: password, newPassword });
  if (res.status !== 200) throw new Error(`change-password failed ${res.status}: ${JSON.stringify(res.body)}`);
  return { token: res.body.data.accessToken, cookie: extractCookie(res.headers['set-cookie']), user: res.body.data.user };
}

export function auth(session: Session): Record<string, string> {
  return { Authorization: `Bearer ${session.token}` };
}

/** Creates a user with the given role codes and returns a ready session. */
export async function createStaff(
  ctx: TestContext,
  admin: Session,
  opts: { email: string; roleCodes: string[]; branchId: string; fullName?: string },
): Promise<Session> {
  const roles = await ctx.http().get(`${API}/roles`).set(auth(admin));
  const roleIds = (roles.body.data as Array<{ _id: string; code: string }>)
    .filter((r) => opts.roleCodes.includes(r.code))
    .map((r) => r._id);
  const res = await ctx
    .http()
    .post(`${API}/users`)
    .set(auth(admin))
    .send({ email: opts.email, fullName: opts.fullName ?? opts.email.split('@')[0], roleIds, branchId: opts.branchId });
  if (res.status !== 201) throw new Error(`create user failed ${res.status}: ${JSON.stringify(res.body)}`);
  return loginReady(ctx, opts.email, res.body.data.temporaryPassword);
}
