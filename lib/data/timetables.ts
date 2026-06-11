import { Timetable, OperatingDay, TimetableDeparture, Variant, RouteCorridor } from '@/types';
import { Filter } from 'mongodb';
import { generateId, addMinutesToTime } from './helpers';
import { calculateCoreNumber, formatTrainNumber } from '@/lib/trainNumbers';
import { calculateVariantTimes } from '@/lib/routeTimes';
import { timetablesRepo } from '@/lib/db/collections';

export async function getTimetables(): Promise<Timetable[]> {
  return timetablesRepo.findAll();
}

export async function getTimetable(id: string): Promise<Timetable | undefined> {
  return timetablesRepo.findById(id);
}

export async function getTimetablesByVariant(variantId: string): Promise<Timetable[]> {
  return timetablesRepo.find({ variantId } as Filter<Timetable>);
}

export async function getTimetablesByVariants(variantIds: string[]): Promise<Timetable[]> {
  if (variantIds.length === 0) return [];
  return timetablesRepo.find({ variantId: { $in: variantIds } } as Filter<Timetable>);
}

// The meta operating-day token that also covers a concrete weekday/weekend day.
function metaDaysFor(day: OperatingDay): OperatingDay[] {
  const days: OperatingDay[] = [day];
  if (['monday', 'tuesday', 'wednesday', 'thursday', 'friday'].includes(day)) {
    days.push('weekdays');
  }
  if (['saturday', 'sunday'].includes(day)) {
    days.push('weekends');
  }
  return days;
}

export async function getTimetablesByDay(day: OperatingDay): Promise<Timetable[]> {
  // Push the day-matching logic (including weekdays/weekends meta tokens) into
  // the query so we never load the whole collection just to filter it.
  return timetablesRepo.find({
    operatingDays: { $in: metaDaysFor(day) },
  } as Filter<Timetable>);
}

/**
 * Get all train numbers currently in use
 */
export async function getAllTrainNumbers(): Promise<string[]> {
  return timetablesRepo.distinct('trainNumber');
}

/**
 * Check if a train number is unique across all timetables
 * @param trainNumber - The train number to check
 * @param excludeId - Optional timetable ID to exclude (for edit operations)
 */
export async function isTrainNumberUnique(trainNumber: string, excludeId?: string): Promise<boolean> {
  const filter = excludeId
    ? ({ trainNumber, id: { $ne: excludeId } } as Filter<Timetable>)
    : ({ trainNumber } as Filter<Timetable>);
  const count = await timetablesRepo.count(filter);
  return count === 0;
}

export async function createTimetable(data: Omit<Timetable, 'id'>): Promise<Timetable> {
  const timetable: Timetable = { id: generateId(), ...data };
  return timetablesRepo.insertOne(timetable);
}

/**
 * Insert pre-built timetables (each already carrying an `id`) in one batch.
 * Used by the schedule generator.
 */
export async function insertTimetables(timetables: Timetable[]): Promise<number> {
  await timetablesRepo.insertMany(timetables);
  return timetables.length;
}

export async function updateTimetable(id: string, updates: Partial<Omit<Timetable, 'id'>>): Promise<Timetable> {
  const updated = await timetablesRepo.updateById(id, updates);
  if (!updated) {
    throw new Error(`Timetable with id ${id} not found`);
  }
  return updated;
}

export async function deleteTimetable(id: string): Promise<void> {
  const deleted = await timetablesRepo.deleteById(id);
  if (!deleted) {
    throw new Error(`Timetable with id ${id} not found`);
  }
}

export async function deleteTimetablesByVariant(variantId: string): Promise<void> {
  await timetablesRepo.deleteMany({ variantId } as Filter<Timetable>);
}

interface GenerateTimetablesParams {
  variant: Variant;
  routes: RouteCorridor[];  // Routes for calculating times
  firstDeparture: string;
  interval: number;
  endTime: string;
  operatingDays: OperatingDay[];
  trainNumberPrefix: string;
  startBaseNumber: number;
}

export async function generateTimetables(params: GenerateTimetablesParams): Promise<Timetable[]> {
  const { variant, routes, firstDeparture, interval, endTime, operatingDays, trainNumberPrefix, startBaseNumber } = params;

  // Calculate variant times from routes
  const calculatedStops = calculateVariantTimes(
    variant.stations,
    variant.routeRefs || [],
    routes
  );

  const generatedTimetables: Timetable[] = [];
  let currentDeparture = firstDeparture;
  let baseNumber = startBaseNumber;

  // The first station's departureOffset includes dwell time, but user expects
  // firstDeparture to be the actual departure time from station 1
  const firstStationOffset = calculatedStops[0]?.departureOffset ?? 0;

  // Get existing train numbers to check for duplicates
  const existingNumbers = new Set(await getAllTrainNumbers());

  // Parse end time for comparison
  const [endHours, endMins] = endTime.split(':').map(Number);
  const endMinutes = endHours * 60 + endMins;

  let trainCount = 0;

  while (true) {
    const [currentHours, currentMins] = currentDeparture.split(':').map(Number);
    const currentMinutes = currentHours * 60 + currentMins;

    // Stop if we've passed the end time
    if (currentMinutes > endMinutes) break;

    // Calculate train number using odd/even rule
    const coreNumber = calculateCoreNumber(baseNumber, variant.direction);
    const trainNumber = formatTrainNumber(trainNumberPrefix, coreNumber);

    // Skip if duplicate
    if (existingNumbers.has(trainNumber)) {
      baseNumber++;
      continue;
    }
    existingNumbers.add(trainNumber);

    // Generate departures for this train using calculated stops
    // Subtract firstStationOffset so that firstDeparture is the actual departure from station 1
    // Filter out pass-through stations
    const departures: TimetableDeparture[] = calculatedStops
      .filter((stop) => stop.stopType !== 'pass')
      .map((stop) => {
        const arrival = stop.arrivalOffset !== null
          ? addMinutesToTime(currentDeparture, stop.arrivalOffset - firstStationOffset)
          : null;
        const departure = stop.departureOffset !== null
          ? addMinutesToTime(currentDeparture, stop.departureOffset - firstStationOffset)
          : null;

        return {
          stationId: stop.stationId,
          arrival,
          departure,
        };
      });

    const timetable: Omit<Timetable, 'id'> = {
      variantId: variant.id,
      trainNumber,
      operatingDays,
      departures,
    };

    generatedTimetables.push({
      id: generateId(),
      ...timetable,
    });

    // Move to next departure
    currentDeparture = addMinutesToTime(currentDeparture, interval);
    baseNumber += 2; // Increment by 2 to get next odd/even number
    trainCount++;

    // Safety limit
    if (trainCount > 100) break;
  }

  // Save all generated timetables
  await timetablesRepo.insertMany(generatedTimetables);

  return generatedTimetables;
}

/**
 * Bulk offset all departure/arrival times for timetables of given variants
 * @param variantIds - Array of variant IDs to update
 * @param offsetMinutes - Minutes to offset (positive = forward, negative = back)
 * @returns Number of timetables updated
 */
export async function bulkOffsetTimetables(
  variantIds: string[],
  offsetMinutes: number
): Promise<number> {
  if (variantIds.length === 0) return 0;

  // Times are "HH:MM" strings, so the offset must be computed in JS rather than
  // by the database. Fetch only the affected timetables, recompute, write back
  // in a single bulk operation.
  const affected = await timetablesRepo.find({
    variantId: { $in: variantIds },
  } as Filter<Timetable>);

  const updates = affected.map((timetable) => ({
    id: timetable.id,
    set: {
      departures: timetable.departures.map((dep) => ({
        stationId: dep.stationId,
        arrival: dep.arrival ? addMinutesToTime(dep.arrival, offsetMinutes) : null,
        departure: dep.departure ? addMinutesToTime(dep.departure, offsetMinutes) : null,
      })),
    } as Partial<Timetable>,
  }));

  await timetablesRepo.bulkSet(updates);
  return updates.length;
}
