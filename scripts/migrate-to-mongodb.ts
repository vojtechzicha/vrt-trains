/**
 * Seed MongoDB from the JSON files in `data/`.
 *
 * This is the one-time (and re-runnable) migration that moves the file-based
 * data store into MongoDB Atlas. It is idempotent: each collection is cleared
 * and re-inserted from the corresponding JSON file, then indexes are ensured.
 *
 * Usage:
 *   1. Put your Atlas connection string in `.env.local`:
 *        MONGODB_URI="mongodb+srv://user:pass@cluster.mongodb.net/?retryWrites=true&w=majority"
 *        MONGODB_DB="vrt"            # optional, defaults to "vrt"
 *   2. Run:  pnpm db:seed
 *
 * The connection string can also be passed inline:
 *   MONGODB_URI="..." pnpm db:seed
 */
import { readFile } from 'fs/promises';
import path from 'path';
import { getDb, closeClient } from '../lib/db/mongodb';
import { COLLECTIONS, ensureIndexes } from '../lib/db/collections';

// Load .env.local if present so `pnpm db:seed` works without inline env vars.
// (Node's loadEnvFile throws if the file is missing — ignore that.)
try {
  process.loadEnvFile(path.join(process.cwd(), '.env.local'));
} catch {
  // no .env.local — rely on the ambient environment
}

interface SeedSource {
  collection: string;
  file: string;
  key: string; // top-level array key inside the JSON file
}

// One entry per collection. lineSchedules.json contributes two collections.
const SOURCES: SeedSource[] = [
  { collection: COLLECTIONS.stations, file: 'stations.json', key: 'stations' },
  { collection: COLLECTIONS.lines, file: 'lines.json', key: 'lines' },
  { collection: COLLECTIONS.variants, file: 'variants.json', key: 'variants' },
  { collection: COLLECTIONS.timetables, file: 'timetables.json', key: 'timetables' },
  { collection: COLLECTIONS.routes, file: 'routes.json', key: 'routes' },
  { collection: COLLECTIONS.patterns, file: 'lineSchedules.json', key: 'patterns' },
  { collection: COLLECTIONS.lineSchedules, file: 'lineSchedules.json', key: 'lineSchedules' },
];

async function readArray(file: string, key: string): Promise<Record<string, unknown>[]> {
  const fullPath = path.join(process.cwd(), 'data', file);
  const parsed = JSON.parse(await readFile(fullPath, 'utf-8'));
  const arr = parsed[key];
  if (!Array.isArray(arr)) {
    throw new Error(`Expected array at "${key}" in ${file}, got ${typeof arr}`);
  }
  return arr;
}

async function main(): Promise<void> {
  if (!process.env.MONGODB_URI) {
    throw new Error(
      'MONGODB_URI is not set. Add it to .env.local or pass it inline:\n' +
        '  MONGODB_URI="mongodb+srv://..." pnpm db:seed'
    );
  }

  const db = await getDb();
  console.log(`Seeding database "${db.databaseName}"...\n`);

  for (const source of SOURCES) {
    const docs = await readArray(source.file, source.key);
    const col = db.collection(source.collection);

    await col.deleteMany({});
    if (docs.length > 0) {
      await col.insertMany(docs);
    }

    const count = await col.countDocuments();
    console.log(`  ${source.collection.padEnd(14)} ${count} document(s)`);
  }

  console.log('\nEnsuring indexes...');
  await ensureIndexes();

  console.log('Done.');
}

main()
  .catch((err) => {
    console.error('\nSeed failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeClient();
  });
