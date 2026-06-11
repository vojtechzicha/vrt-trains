import { IndexDescription } from 'mongodb';
import { getDb } from './mongodb';

/** Canonical collection names, kept in one place. */
export const COLLECTIONS = {
  stations: 'stations',
  lines: 'lines',
  variants: 'variants',
  timetables: 'timetables',
  routes: 'routes',
  patterns: 'patterns',
  lineSchedules: 'lineSchedules',
} as const;

/**
 * Index definitions per collection. The unique `id` index enforces the app's
 * primary key; the rest back the query filters used by the data layer so reads
 * stay fast as collections grow (notably `variants` and `timetables`).
 */
const INDEXES: Record<string, IndexDescription[]> = {
  [COLLECTIONS.stations]: [
    { key: { id: 1 }, unique: true },
    { key: { code: 1 } },
    { key: { isVirtual: 1 } },
  ],
  [COLLECTIONS.lines]: [
    { key: { id: 1 }, unique: true },
    { key: { identifier: 1 } },
  ],
  [COLLECTIONS.variants]: [
    { key: { id: 1 }, unique: true },
    { key: { lineId: 1 } },
    { key: { 'stations.stationId': 1 } },
    { key: { 'routeRefs.routeId': 1 } },
    { key: { outOfSync: 1 } },
  ],
  [COLLECTIONS.timetables]: [
    { key: { id: 1 }, unique: true },
    { key: { variantId: 1 } },
    { key: { trainNumber: 1 } },
    { key: { operatingDays: 1 } },
  ],
  [COLLECTIONS.routes]: [{ key: { id: 1 }, unique: true }],
  [COLLECTIONS.patterns]: [{ key: { id: 1 }, unique: true }],
  [COLLECTIONS.lineSchedules]: [
    { key: { id: 1 }, unique: true },
    { key: { lineId: 1 } },
    { key: { patternId: 1 } },
  ],
};

/** Create all indexes. Idempotent — safe to run repeatedly. */
export async function ensureIndexes(): Promise<void> {
  const db = await getDb();
  await Promise.all(
    Object.entries(INDEXES).map(([name, indexes]) =>
      db.collection(name).createIndexes(indexes)
    )
  );
}

// Ensure indexes exactly once per process. The repository awaits this before
// its first query so a freshly provisioned database is indexed automatically,
// without any separate setup/seed step. Subsequent calls await a settled
// promise (effectively free); a failure clears the cache so it can retry.
let indexPromise: Promise<void> | undefined;

export function ensureIndexesOnce(): Promise<void> {
  if (!indexPromise) {
    indexPromise = ensureIndexes().catch((err) => {
      indexPromise = undefined;
      throw err;
    });
  }
  return indexPromise;
}
