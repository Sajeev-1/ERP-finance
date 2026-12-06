import type { INestApplication } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import type { AppConfig } from './config/env.validation.js';

/**
 * HTTP-level setup shared by main.ts and the e2e tests, so tests exercise the
 * exact production pipeline (prefix, CORS, cookies, security headers).
 */
export function configureApp(nestApp: INestApplication): AppConfig {
  const app = nestApp as NestExpressApplication;
  const config = app.get(ConfigService).getOrThrow<AppConfig>('app');

  app.set('trust proxy', config.trustProxy);
  app.disable('x-powered-by');
  app.use(
    helmet({
      // The API only serves JSON; the relaxed CSP is needed solely by Swagger UI.
      contentSecurityPolicy: config.swaggerEnabled ? false : undefined,
      crossOriginResourcePolicy: { policy: 'same-site' },
    }),
  );
  app.use(cookieParser());
  // API responses carry customer and financial data: keep them out of browser, proxy and service-worker caches.
  const apiPath = `/${config.apiPrefix}`;
  app.use((req: { path: string }, res: { setHeader(name: string, value: string): void }, next: () => void) => {
    if (req.path.startsWith(apiPath)) {
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
    }
    next();
  });
  app.setGlobalPrefix(config.apiPrefix);
  app.enableCors({
    origin: config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id', 'Content-Disposition'],
    maxAge: 600,
  });
  app.enableShutdownHooks();

  const swaggerAllowed = !config.isProduction || config.swaggerEnabled;
  if (swaggerAllowed && config.swaggerEnabled) {
    const document = SwaggerModule.createDocument(
      app,
      new DocumentBuilder()
        .setTitle('Finance Company ERP API')
        .setDescription(
          'REST API of the Finance Company ERP. All amounts are integer cents (LKR). Dates are yyyy-MM-dd.',
        )
        .setVersion('1.0')
        .addBearerAuth()
        .build(),
    );
    SwaggerModule.setup('api/docs', app, document, { swaggerOptions: { persistAuthorization: false } });
  }
  return config;
}
