import { Station } from '@/types';
import { Filter } from 'mongodb';
import { generateId } from './helpers';
import { getVariantsByStation, updateMultipleVariantPlatforms } from './variants';
import { getPlatformCodes } from '../platforms/helpers';
import { stationsRepo } from '@/lib/db/collections';

// Locale-aware name sort, kept in JS to preserve exact ordering semantics.
function byName(a: Station, b: Station): number {
  return a.name.localeCompare(b.name);
}

export async function getStations(): Promise<Station[]> {
  const stations = await stationsRepo.findAll();
  return stations.sort(byName);
}

export async function getStation(id: string): Promise<Station | undefined> {
  return stationsRepo.findById(id);
}

export async function getStationByCode(code: string): Promise<Station | undefined> {
  return stationsRepo.findOne({ code } as Filter<Station>);
}

export async function createStation(data: Omit<Station, 'id'>): Promise<Station> {
  const station: Station = { id: generateId(), ...data };
  return stationsRepo.insertOne(station);
}

export async function updateStation(
  id: string,
  updates: Partial<Omit<Station, 'id'>>
): Promise<Station> {
  const oldStation = await stationsRepo.findById(id);
  if (!oldStation) {
    throw new Error(`Station with id ${id} not found`);
  }

  // Handle platform deletion cascade - clear assignments for removed platforms
  if (updates.platforms && Array.isArray(updates.platforms)) {
    const newCodes = new Set(getPlatformCodes(updates.platforms));
    const oldCodes = new Set(getPlatformCodes(oldStation.platforms || []));

    // Find removed platform codes
    const removedCodes = [...oldCodes].filter((code) => !newCodes.has(code));

    if (removedCodes.length > 0) {
      // Get all variants that serve this station
      const variants = await getVariantsByStation(id);

      // Find variants with assignments to removed platforms and clear them
      const platformUpdates: { variantId: string; stationId: string; platform: string }[] = [];

      for (const variant of variants) {
        const stop = variant.stations.find((s) => s.stationId === id);
        if (stop && removedCodes.includes(stop.platform)) {
          platformUpdates.push({
            variantId: variant.id,
            stationId: id,
            platform: '', // Clear the assignment
          });
        }
      }

      if (platformUpdates.length > 0) {
        await updateMultipleVariantPlatforms(platformUpdates);
      }
    }
  }

  const updated = await stationsRepo.updateById(id, updates);
  if (!updated) {
    throw new Error(`Station with id ${id} not found`);
  }
  return updated;
}

export async function deleteStation(id: string): Promise<void> {
  const deleted = await stationsRepo.deleteById(id);
  if (!deleted) {
    throw new Error(`Station with id ${id} not found`);
  }
}

// Virtual station functions
export async function getVirtualStations(): Promise<Station[]> {
  const stations = await stationsRepo.find({ isVirtual: true } as Filter<Station>);
  return stations.sort(byName);
}

export async function getPhysicalStations(): Promise<Station[]> {
  const stations = await stationsRepo.find({ isVirtual: { $ne: true } } as Filter<Station>);
  return stations.sort(byName);
}

export async function getMemberStations(virtualStationId: string): Promise<Station[]> {
  const virtualStation = await getStation(virtualStationId);
  if (!virtualStation || !virtualStation.isVirtual || !virtualStation.memberStationIds) {
    return [];
  }

  const members = await stationsRepo.find({
    id: { $in: virtualStation.memberStationIds },
  } as Filter<Station>);
  const memberMap = new Map(members.map((s) => [s.id, s]));

  // Preserve the order declared in memberStationIds.
  return virtualStation.memberStationIds
    .map((id) => memberMap.get(id))
    .filter((s): s is Station => s !== undefined);
}
