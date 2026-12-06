import mongoose from 'mongoose';
import { COLLECTIONS } from './collections.js';
import { REQUIRED_DB_NAME } from './database-verifier.service.js';

export interface PreflightResult {
  /** The ERP settings document exists, i.e. this database was set up by the ERP. */
  initialised: boolean;
  /** ERP collection names that already exist AND contain documents. */
  nonEmptyCollisions: string[];
}

/**
 * Read-only look at ER-ask BEFORE the application boots (booting builds
 * indexes, which creates empty collections and would hide what was there).
 * Only names and counts are read; no documents are printed or modified.
 */
export async function preflight(uri: string | undefined): Promise<PreflightResult> {
  if (!uri) throw new Error('MONGODB_URI is not set (backend/.env)');
  const client = await mongoose.mongo.MongoClient.connect(uri, { serverSelectionTimeoutMS: 15_000 });
  try {
    const db = client.db(REQUIRED_DB_NAME);
    const existing = new Set((await db.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name));
    const initialised = existing.has(COLLECTIONS.settings) && (await db.collection(COLLECTIONS.settings).countDocuments({ _id: 'global' as never })) > 0;
    const nonEmptyCollisions: string[] = [];
    for (const name of Object.values(COLLECTIONS)) {
      if (existing.has(name) && (await db.collection(name).estimatedDocumentCount()) > 0) nonEmptyCollisions.push(name);
    }
    return { initialised, nonEmptyCollisions };
  } finally {
    await client.close();
  }
}
