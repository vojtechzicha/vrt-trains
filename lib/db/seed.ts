import { Document } from 'mongodb';
import { getDb } from './mongodb';
import { ensureIndexes } from './collections';

/** Map of collection name -> documents to load into it. */
export type SeedData = Record<string, unknown[]>;

export interface SeedResult {
  seeded: boolean;
  counts: Record<string, number>;
  message: string;
}

/**
 * Load the given datasets into MongoDB.
 *
 * By default this is a no-op if any target collection already contains data,
 * so it is safe to expose/trigger more than once without clobbering live edits.
 * Pass `{ force: true }` to clear and re-insert every collection.
 *
 * Shared by the CLI seed script and the one-time HTTP seed endpoint.
 */
export async function seedDatabase(
  data: SeedData,
  opts: { force?: boolean } = {}
): Promise<SeedResult> {
  const db = await getDb();
  const names = Object.keys(data);

  // Count existing documents so we never silently wipe a populated database.
  const existing: Record<string, number> = {};
  let total = 0;
  for (const name of names) {
    const count = await db.collection(name).countDocuments();
    existing[name] = count;
    total += count;
  }

  if (total > 0 && !opts.force) {
    return {
      seeded: false,
      counts: existing,
      message:
        'Database already contains data; nothing was changed. ' +
        'Re-run with force to clear and re-seed.',
    };
  }

  const counts: Record<string, number> = {};
  for (const [name, docs] of Object.entries(data)) {
    const col = db.collection(name);
    await col.deleteMany({});
    if (docs.length > 0) {
      // Spread each doc so the driver mutates copies (adding `_id`) rather than
      // the source objects.
      await col.insertMany(docs.map((d) => ({ ...(d as Document) })));
    }
    counts[name] = await col.countDocuments();
  }

  await ensureIndexes();

  return { seeded: true, counts, message: 'Database seeded successfully.' };
}
