import { describe, expect, it } from 'vitest';
import { envValidationSchema, TEMPLATE_PLACEHOLDERS } from './env.validation.js';

const base = {
  MONGODB_URI: 'mongodb+srv://user:pass@cluster.example.net/ER-ask',
  JWT_ACCESS_SECRET: 'x'.repeat(48),
};
const validate = (env: Record<string, unknown>) => envValidationSchema.validate(env, { abortEarly: false }).error?.message;

describe('envValidationSchema', () => {
  it('accepts template-like values outside production', () => {
    expect(validate({ ...base, JWT_ACCESS_SECRET: TEMPLATE_PLACEHOLDERS.jwtSecret, SEED_ADMIN_PASSWORD: TEMPLATE_PLACEHOLDERS.adminPassword })).toBeUndefined();
  });

  it('accepts a proper production configuration', () => {
    expect(validate({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'true' })).toBeUndefined();
  });

  it('rejects the template JWT secret in production', () => {
    expect(validate({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'true', JWT_ACCESS_SECRET: TEMPLATE_PLACEHOLDERS.jwtSecret })).toMatch(/JWT_ACCESS_SECRET/);
  });

  it('rejects the template admin password in production', () => {
    expect(validate({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'true', SEED_ADMIN_PASSWORD: TEMPLATE_PLACEHOLDERS.adminPassword })).toMatch(/SEED_ADMIN_PASSWORD/);
  });

  it('requires secure cookies in production', () => {
    expect(validate({ ...base, NODE_ENV: 'production' })).toMatch(/COOKIE_SECURE/);
    expect(validate({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'false' })).toMatch(/COOKIE_SECURE/);
  });

  it('only allows the ER-ask database', () => {
    expect(validate({ ...base, MONGODB_DB_NAME: 'other' })).toMatch(/MONGODB_DB_NAME/);
  });
});
