import { IndexDescription } from 'mongodb';
import {
  Station,
  Line,
  Variant,
  Timetable,
  RouteCorridor,
  OperatingPattern,
  LineSchedule,
} from '@/types';
import { Repository } from './repository';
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

export const stationsRepo = new Repository<Station>(COLLECTIONS.stations);
export const linesRepo = new Repository<Line>(COLLECTIONS.lines);
export const variantsRepo = new Repository<Variant>(COLLECTIONS.variants);
export const timetablesRepo = new Repository<Timetable>(COLLECTIONS.timetables);
export const routesRepo = new Repository<RouteCorridor>(COLLECTIONS.routes);
export const patternsRepo = new Repository<OperatingPattern>(COLLECTIONS.patterns);
export const lineSchedulesRepo = new Repository<LineSchedule>(COLLECTIONS.lineSchedules);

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
