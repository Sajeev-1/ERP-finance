/**
 * READ-ONLY inspection of the target MongoDB database.
 *
 *   pnpm db:inspect
 *
 * - Verifies the configured database name is exactly "ER-ask".
 * - Reports server version and whether multi-document transactions are supported.
 * - Lists existing collections with document counts, index names and the
 *   top-level FIELD NAMES of one sample document (never values — no customer
 *   data or secrets are printed).
 * - Compares existing collections with the collections this ERP will create
 *   (src/database/collections.ts) and flags collisions.
 *
 * It performs no writes: no inserts, no index builds, no drops.
 */
import mongoose from 'mongoose';
import { COLLECTIONS } from '../src/database/collections.js';

const EXPECTED_DB = 'ER-ask';

function redactUri(uri: string): string {
  try {
    const u = new URL(uri);
    return `${u.protocol}//${u.hostname}`;
  } catch {
    return '<unparseable URI>';
  }
}

function dbNameFromUri(uri: string): string | null {
  try {
    const path = new URL(uri).pathname.replace(/^\//, '');
    return path ? decodeURIComponent(path) : null;
  } catch {
    return null;
  }
}

async function main(): Promise<void> {
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME ?? EXPECTED_DB;

  if (!uri) {
    console.error('✖ MONGODB_URI is not set. Create backend/.env from backend/.env.example.');
    process.exit(1);
  }
  if (uri.includes('<username>') || uri.includes('<password>')) {
    console.error('✖ MONGODB_URI still contains placeholders. Put the real Atlas URI in backend/.env.');
    process.exit(1);
  }
  if (dbName !== EXPECTED_DB) {
    console.error(`✖ MONGODB_DB_NAME is "${dbName}" but must be "${EXPECTED_DB}". Aborting.`);
    process.exit(1);
  }
  const uriDb = dbNameFromUri(uri);
  if (uriDb && uriDb !== EXPECTED_DB) {
    console.warn(
      `⚠ The URI path names database "${uriDb}"; the app always connects with dbName="${EXPECTED_DB}".`,
    );
  }

  console.log(`→ Connecting to ${redactUri(uri)} (db: ${dbName}) — read-only inspection`);
  const conn = await mongoose
    .createConnection(uri, {
      dbName,
      autoCreate: false,
      autoIndex: false,
      serverSelectionTimeoutMS: 15000,
      readPreference: 'primaryPreferred',
    })
    .asPromise();

  try {
    const db = conn.db;
    if (!db) throw new Error('No database handle');
    if (db.databaseName !== EXPECTED_DB) {
      throw new Error(`Connected database is "${db.databaseName}", expected "${EXPECTED_DB}"`);
    }
    console.log(`✔ Connected database name verified: ${db.databaseName}`);

    const admin = db.admin();
    const hello = (await db.command({ hello: 1 })) as Record<string, unknown>;
    let version = 'unknown';
    try {
      version = String(((await admin.serverInfo()) as { version?: string }).version ?? 'unknown');
    } catch {
      /* serverInfo may be restricted */
    }
    const isReplicaSet = Boolean(hello.setName);
    const isSharded = hello.msg === 'isdbgrid';
    console.log(`✔ Server version: ${version}`);
    console.log(
      isReplicaSet || isSharded
        ? `✔ Transactions supported (${isReplicaSet ? `replica set "${String(hello.setName)}"` : 'sharded cluster'})`
        : '✖ Transactions NOT supported (standalone server) — the ERP requires a replica set',
    );

    try {
      const dbs = await admin.listDatabases({ nameOnly: true });
      const names = dbs.databases.map((d) => d.name);
      console.log(`ℹ Databases visible to this user: ${names.join(', ')}`);
      const similar = names.filter(
        (n) => n !== EXPECTED_DB && n.toLowerCase() === EXPECTED_DB.toLowerCase(),
      );
      if (similar.length) {
        console.warn(`⚠ Similarly named database(s) exist with different case: ${similar.join(', ')}`);
      }
      if (!names.includes(EXPECTED_DB)) {
        console.log(`ℹ Database "${EXPECTED_DB}" does not exist yet — it will be created on first write.`);
      }
    } catch {
      console.log('ℹ listDatabases not permitted for this user (fine).');
    }

    const collections = (await db.listCollections({}, { nameOnly: false }).toArray()).sort((a, b) =>
      a.name.localeCompare(b.name),
    );
    console.log(`\n=== Existing collections in ${EXPECTED_DB}: ${collections.length} ===`);
    for (const c of collections) {
      if (c.type === 'view') {
        console.log(`• ${c.name} (view)`);
        continue;
      }
      const coll = db.collection(c.name);
      const count = await coll.estimatedDocumentCount();
      const indexes = (await coll.indexes()).map((i) => i.name);
      const sample = await coll.findOne({}, { projection: {} });
      const fields = sample ? Object.keys(sample).sort() : [];
      console.log(`• ${c.name}`);
      console.log(`    documents: ~${count}`);
      console.log(`    indexes:   ${indexes.join(', ') || '(none)'}`);
      console.log(`    fields:    ${fields.join(', ') || '(empty collection)'}`);
    }

    const existing = new Set(collections.map((c) => c.name));
    const planned = Object.values(COLLECTIONS);
    const collisions = planned.filter((n) => existing.has(n));
    console.log(`\n=== ERP collections planned: ${planned.length} ===`);
    if (collisions.length) {
      console.warn(`⚠ COLLISIONS with existing collections: ${collisions.join(', ')}`);
      console.warn('  Review the field lists above before seeding. Adjust src/database/collections.ts if needed.');
    } else {
      console.log('✔ No collisions — every ERP collection name is free.');
    }
    const unrelated = [...existing].filter((n) => !planned.includes(n as never));
    if (unrelated.length) {
      console.log(`ℹ Pre-existing collections the ERP will not touch: ${unrelated.join(', ')}`);
    }
  } finally {
    await conn.close();
  }
}

main().catch((err: unknown) => {
  const message = err instanceof Error ? err.message : String(err);
  // Never echo the URI (it may contain credentials) — redact anything that looks like one.
  console.error(`✖ Inspection failed: ${message.replace(/mongodb(\+srv)?:\/\/[^\s]+/g, '<redacted-uri>')}`);
  process.exit(1);
});
