import { Module, ValidationPipe, type MiddlewareConsumer, type NestModule } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { LoggerModule } from 'nestjs-pino';
import { AccountingModule } from './accounting/accounting.module.js';
import { ApprovalsModule } from './approvals/approvals.module.js';
import { AuditInterceptor } from './audit-logs/audit.interceptor.js';
import { AuditLogsModule } from './audit-logs/audit-logs.module.js';
import { AuthModule } from './auth/auth.module.js';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard.js';
import { BranchesModule } from './branches/branches.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { PermissionsGuard } from './common/guards/permissions.guard.js';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor.js';
import { sanitizeBody } from './common/middleware/sanitize-body.middleware.js';
import { SecurityModule } from './common/security/security.module.js';
import { appConfig, envValidationSchema, type AppConfig } from './config/env.validation.js';
import { loggerConfig } from './config/logger.config.js';
import { CollectionsModule } from './collections/collections.module.js';
import { CustomersModule } from './customers/customers.module.js';
import { DashboardModule } from './dashboard/dashboard.module.js';
import { DatabaseModule } from './database/database.module.js';
import { DisbursementsModule } from './disbursements/disbursements.module.js';
import { DocumentsModule } from './documents/documents.module.js';
import { InquiriesModule } from './inquiries/inquiries.module.js';
import { JobsModule } from './jobs/jobs.module.js';
import { LoanProductsModule } from './loan-products/loan-products.module.js';
import { LoansModule } from './loans/loans.module.js';
import { HealthController } from './health/health.controller.js';
import { HrModule } from './hr/hr.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PermissionsModule } from './permissions/permissions.module.js';
import { RepaymentsModule } from './repayments/repayments.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { RolesModule } from './roles/roles.module.js';
import { SeedModule } from './seed/seed.module.js';
import { SettingsModule } from './settings/settings.module.js';
import { UsersModule } from './users/users.module.js';
import { CREDENTIALS_THROTTLER, credentialTracker, isCredentialRoute } from './common/security/throttling.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      envFilePath: ['.env'],
      // Tests must never pick up a developer's real database credentials.
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      load: [appConfig],
      validationSchema: envValidationSchema,
    }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => loggerConfig(config.getOrThrow<AppConfig>('app')),
    }),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const enabled = config.getOrThrow<AppConfig>('app').rateLimitEnabled;
        return {
          throttlers: [
            { name: 'default', ttl: 60_000, limit: 300 },
            {
              name: CREDENTIALS_THROTTLER,
              ttl: 60_000,
              limit: 10,
              getTracker: credentialTracker,
              skipIf: (context) => !enabled || !isCredentialRoute(context),
            },
          ],
          skipIf: () => !enabled,
        };
      },
    }),
    ScheduleModule.forRoot(),
    DatabaseModule,
    SecurityModule,
    AuditLogsModule,
    SettingsModule,
    NotificationsModule,
    BranchesModule,
    RolesModule,
    PermissionsModule,
    UsersModule,
    AuthModule,
    SeedModule,
    DocumentsModule,
    CustomersModule,
    InquiriesModule,
    AccountingModule,
    JobsModule,
    LoanProductsModule,
    ApprovalsModule,
    LoansModule,
    DisbursementsModule,
    RepaymentsModule,
    CollectionsModule,
    DashboardModule,
    ReportsModule,
    HrModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        stopAtFirstError: false,
      }),
    },
    // Registration order matters: the envelope wraps the audit interceptor.
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Runs after body parsing (unlike app.use() in main.ts).
    consumer.apply(sanitizeBody).forRoutes('*path');
  }
}
