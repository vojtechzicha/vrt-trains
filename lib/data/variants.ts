import { Variant } from '@/types';
import { AnyBulkWriteOperation, Filter } from 'mongodb';
import { generateId } from './helpers';
import { variantsRepo } from '@/lib/db/collections';

export async function getVariants(): Promise<Variant[]> {
  return variantsRepo.findAll();
}

export async function getVariant(id: string): Promise<Variant | undefined> {
  return variantsRepo.findById(id);
}

export async function getVariantsByLine(lineId: string): Promise<Variant[]> {
  return variantsRepo.find({ lineId } as Filter<Variant>);
}

export async function getVariantsByStation(stationId: string): Promise<Variant[]> {
  return variantsRepo.find({ 'stations.stationId': stationId } as Filter<Variant>);
}

export async function createVariant(data: Omit<Variant, 'id'>): Promise<Variant> {
  const variant: Variant = { id: generateId(), ...data };
  return variantsRepo.insertOne(variant);
}

export async function updateVariant(
  id: string,
  updates: Partial<Omit<Variant, 'id'>>
): Promise<Variant> {
  const updated = await variantsRepo.updateById(id, updates);
  if (!updated) {
    throw new Error(`Variant with id ${id} not found`);
  }
  return updated;
}

export async function deleteVariant(id: string): Promise<void> {
  const deleted = await variantsRepo.deleteById(id);
  if (!deleted) {
    throw new Error(`Variant with id ${id} not found`);
  }
}

export async function deleteVariantsByLine(lineId: string): Promise<string[]> {
  const variants = await variantsRepo.find({ lineId } as Filter<Variant>);
  const deletedVariantIds = variants.map((v) => v.id);
  if (deletedVariantIds.length > 0) {
    await variantsRepo.deleteMany({ lineId } as Filter<Variant>);
  }
  return deletedVariantIds;
}

export async function duplicateVariant(
  sourceId: string,
  options: { code: string; name: string; truncateAtStationId?: string }
): Promise<Variant> {
  const source = await getVariant(sourceId);
  if (!source) {
    throw new Error(`Source variant with id ${sourceId} not found`);
  }

  let stations = [...source.stations];

  // Truncate if a station ID is provided
  if (options.truncateAtStationId) {
    const truncateIndex = stations.findIndex(
      (s) => s.stationId === options.truncateAtStationId
    );
    if (truncateIndex !== -1) {
      stations = stations.slice(0, truncateIndex + 1);
      // Note: Last station is implicitly terminal (departure calculated as null on-the-fly)
    }
  }

  const newVariant: Omit<Variant, 'id'> = {
    lineId: source.lineId,
    code: options.code,
    name: options.name,
    direction: source.direction,
    routeRefs: source.routeRefs || [],
    stations: stations.map((s, i) => ({ ...s, sequence: i + 1 })),
  };

  return createVariant(newVariant);
}

export async function updateVariantPlatformAtStation(
  variantId: string,
  stationId: string,
  platform: string
): Promise<Variant> {
  const variant = await variantsRepo.findById(variantId);
  if (!variant) {
    throw new Error(`Variant with id ${variantId} not found`);
  }

  const stationIndex = variant.stations.findIndex((s) => s.stationId === stationId);
  if (stationIndex === -1) {
    throw new Error(`Station ${stationId} not found in variant ${variantId}`);
  }

  variant.stations[stationIndex] = {
    ...variant.stations[stationIndex],
    platform,
  };

  const updated = await variantsRepo.updateById(variantId, { stations: variant.stations });
  return updated ?? variant;
}

export async function updateMultipleVariantPlatforms(
  updates: { variantId: string; stationId: string; platform: string }[]
): Promise<void> {
  if (updates.length === 0) return;

  // Update the matching stop in-place via a positional array filter, so each
  // variant is touched once without re-reading its full stop list.
  const col = await variantsRepo.collection();
  const ops: AnyBulkWriteOperation<Variant>[] = updates.map((update) => ({
    updateOne: {
      filter: { id: update.variantId } as Filter<Variant>,
      update: { $set: { 'stations.$[stop].platform': update.platform } },
      arrayFilters: [{ 'stop.stationId': update.stationId }],
    },
  }));

  await col.bulkWrite(ops);
}
