/**
 * pnpm seed — idempotent reference data + first super-admin.
 *
 * Safety: if any ERP collection already exists in ER-ask but the ERP settings
 * document does not (i.e. the database was never initialised by this ERP),
 * the seeder refuses to run unless --allow-existing is passed after review of
 * `pnpm db:inspect`.
 */
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module.js';
import { preflight } from '../database/preflight.js';
import { SeedService } from '../seed/seed.service.js';
import { describeScriptError } from './script-error.js';

async function main(): Promise<void> {
  // Guard BEFORE the app boots: booting builds indexes (creating empty collections).
  const { initialised, nonEmptyCollisions } = await preflight(process.env.MONGODB_URI);
  if (!initialised && nonEmptyCollisions.length && !process.argv.includes('--allow-existing')) {
    console.error(
      `✖ ER-ask already contains data in collections the ERP would use (${nonEmptyCollisions.join(', ')}) but was never initialised by the ERP.\n` +
        '  Run `pnpm db:inspect`, review them, then re-run with `pnpm seed -- --allow-existing` if it is safe.',
    );
    process.exitCode = 1;
    return;
  }

  const app = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn'] });
  try {
    const email = process.env.SEED_ADMIN_EMAIL;
    const password = process.env.SEED_ADMIN_PASSWORD;
    const admin = email && password ? { email, password, fullName: process.env.SEED_ADMIN_NAME ?? 'System Administrator' } : undefined;
    if (!admin) console.warn('⚠ SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD not set — no admin user will be created.');

    const report = await app.get(SeedService).run(admin);
    console.log('✔ Seed finished');
    console.log(`  permissions upserted: ${report.permissions}`);
    console.log(`  roles created:        ${report.rolesCreated.join(', ') || '(none — already present)'}`);
    console.log(`  new permissions granted: ${report.grantsApplied.join(', ') || '(none — up to date)'}`);
    console.log(`  head office created:  ${report.headOfficeCreated}`);
    console.log(`  admin created:        ${report.adminCreated}${report.adminCreated ? ` (${admin!.email}, must change password at first login)` : ''}`);
    for (const [name, value] of Object.entries(report.extra)) console.log(`  ${name}: ${JSON.stringify(value)}`);
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  console.error('✖ Seed failed:', describeScriptError(err));
  process.exit(1);
});
