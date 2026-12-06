import Joi from 'joi';

/**
 * Validates environment variables at startup. The app refuses to boot with a
 * missing or malformed configuration instead of failing later at runtime.
 */
/** Values that ship in .env.example; they must never reach a production deployment. */
export const TEMPLATE_PLACEHOLDERS = {
  jwtSecret: 'change-me-to-a-long-random-string-at-least-32-chars',
  adminPassword: 'ChangeMe!2026',
};
// `then` is Joi's conditional API, not a thenable.
// oxlint-disable-next-line unicorn/no-thenable
const inProduction = (rule: Joi.Schema, otherwise: Joi.Schema) => Joi.when('NODE_ENV', { is: 'production', then: rule, otherwise });

export const envValidationSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'test', 'production').default('development'),
  PORT: Joi.number().port().default(3000),
  API_PREFIX: Joi.string().default('api/v1'),

  MONGODB_URI: Joi.string()
    .uri({ scheme: ['mongodb', 'mongodb+srv'] })
    .required(),
  MONGODB_DB_NAME: Joi.string().valid('ER-ask').default('ER-ask'),

  JWT_ACCESS_SECRET: inProduction(
    Joi.string()
      .min(32)
      .required()
      .invalid(TEMPLATE_PLACEHOLDERS.jwtSecret)
      .pattern(/change-me/i, { invert: true })
      .messages({ 'any.invalid': 'JWT_ACCESS_SECRET still has the template value', 'string.pattern.invert.base': 'JWT_ACCESS_SECRET still has the template value' }),
    Joi.string().min(32).required(),
  ),
  JWT_ACCESS_TTL: Joi.string().default('15m'),
  REFRESH_TOKEN_TTL_DAYS: Joi.number().integer().min(1).max(90).default(7),
  // Refresh cookies must only travel over HTTPS in production.
  COOKIE_SECURE: inProduction(Joi.boolean().valid(true).required().messages({ 'any.only': 'COOKIE_SECURE must be true in production', 'any.required': 'COOKIE_SECURE must be true in production' }), Joi.boolean().default(false)),
  REFRESH_REUSE_GRACE_MS: Joi.number().integer().min(0).max(60_000).default(10_000),
  RATE_LIMIT_ENABLED: Joi.boolean().default(true),

  CORS_ORIGINS: Joi.string().default('http://localhost:5173'),
  TRUST_PROXY: Joi.number().integer().min(0).default(0),

  UPLOAD_DIR: Joi.string().default('./uploads'),
  UPLOAD_MAX_MB: Joi.number().min(1).max(50).default(10),

  TZ_BUSINESS: Joi.string().default('Asia/Colombo'),
  LOG_LEVEL: Joi.string()
    .valid('fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent')
    .default('info'),
  SWAGGER_ENABLED: Joi.boolean().default(true),

  SEED_ADMIN_EMAIL: Joi.string().email().optional(),
  SEED_ADMIN_PASSWORD: inProduction(
    Joi.string().min(10).optional().invalid(TEMPLATE_PLACEHOLDERS.adminPassword).messages({ 'any.invalid': 'SEED_ADMIN_PASSWORD still has the template value' }),
    Joi.string().min(10).optional(),
  ),
  SEED_ADMIN_NAME: Joi.string().optional(),
  SEED_DEMO_PASSWORD: Joi.string().min(10).optional(),
});

export interface AppConfig {
  nodeEnv: 'development' | 'test' | 'production';
  isProduction: boolean;
  port: number;
  apiPrefix: string;
  mongo: { uri: string; dbName: string };
  jwt: { accessSecret: string; accessTtl: string; refreshTtlDays: number; reuseGraceMs: number };
  rateLimitEnabled: boolean;
  cookieSecure: boolean;
  corsOrigins: string[];
  trustProxy: number;
  uploads: { dir: string; maxBytes: number };
  businessTimezone: string;
  logLevel: string;
  swaggerEnabled: boolean;
}

export const appConfig = (): { app: AppConfig } => {
  const env = process.env;
  const nodeEnv = (env.NODE_ENV ?? 'development') as AppConfig['nodeEnv'];
  return {
    app: {
      nodeEnv,
      isProduction: nodeEnv === 'production',
      port: Number(env.PORT ?? 3000),
      apiPrefix: env.API_PREFIX ?? 'api/v1',
      mongo: { uri: env.MONGODB_URI ?? '', dbName: env.MONGODB_DB_NAME ?? 'ER-ask' },
      jwt: {
        accessSecret: env.JWT_ACCESS_SECRET ?? '',
        accessTtl: env.JWT_ACCESS_TTL ?? '15m',
        refreshTtlDays: Number(env.REFRESH_TOKEN_TTL_DAYS ?? 7),
        reuseGraceMs: Number(env.REFRESH_REUSE_GRACE_MS ?? 10_000),
      },
      rateLimitEnabled: String(env.RATE_LIMIT_ENABLED ?? 'true') === 'true',
      cookieSecure: String(env.COOKIE_SECURE) === 'true',
      corsOrigins: (env.CORS_ORIGINS ?? 'http://localhost:5173')
        .split(',')
        .map((o) => o.trim())
        .filter(Boolean),
      trustProxy: Number(env.TRUST_PROXY ?? 0),
      uploads: {
        dir: env.UPLOAD_DIR ?? './uploads',
        maxBytes: Number(env.UPLOAD_MAX_MB ?? 10) * 1024 * 1024,
      },
      businessTimezone: env.TZ_BUSINESS ?? 'Asia/Colombo',
      logLevel: env.LOG_LEVEL ?? 'info',
      swaggerEnabled: String(env.SWAGGER_ENABLED ?? 'true') === 'true',
    },
  };
};
