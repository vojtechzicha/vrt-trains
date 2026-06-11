/**
 * Seed MongoDB from the JSON files in `data/` (CLI).
 *
 * This is the one-time (and re-runnable) migration that moves the file-based
 * data store into MongoDB Atlas. It clears and re-inserts every collection,
 * then ensures indexes.
 *
 * Most users on a hosted setup (e.g. Vercel) won't run this — they can use the
 * one-time HTTP seed endpoint instead (see README). This script is for local
 * or CI seeding where you can run a terminal.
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
import { closeClient } from '../lib/db/mongodb';
import { COLLECTIONS } from '../lib/db/collections';
import { seedDatabase, SeedData } from '../lib/db/seed';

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

async function readArray(file: string, key: string): Promise<unknown[]> {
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

  const data: SeedData = {};
  for (const source of SOURCES) {
    data[source.collection] = await readArray(source.file, source.key);
  }

  // CLI seeding is an explicit action, so force a clean re-seed.
  const result = await seedDatabase(data, { force: true });

  console.log(result.message);
  for (const [name, count] of Object.entries(result.counts)) {
    console.log(`  ${name.padEnd(14)} ${count} document(s)`);
  }
}

main()
  .catch((err) => {
    console.error('\nSeed failed:', err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await closeClient();
  });
