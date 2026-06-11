import { OperatingPattern, LineSchedule } from '@/types';
import { Filter } from 'mongodb';
import { generateId } from './helpers';
import { patternsRepo, lineSchedulesRepo } from '@/lib/db/collections';

// Pattern CRUD operations
export async function getPatterns(): Promise<OperatingPattern[]> {
  return patternsRepo.findAll();
}

export async function getPattern(id: string): Promise<OperatingPattern | undefined> {
  return patternsRepo.findById(id);
}

export async function createPattern(patternData: Omit<OperatingPattern, 'id'>): Promise<OperatingPattern> {
  const pattern: OperatingPattern = { id: generateId(), ...patternData };
  return patternsRepo.insertOne(pattern);
}

export async function updatePattern(
  id: string,
  updates: Partial<Omit<OperatingPattern, 'id'>>
): Promise<OperatingPattern> {
  const updated = await patternsRepo.updateById(id, updates);
  if (!updated) {
    throw new Error(`Pattern with id ${id} not found`);
  }
  return updated;
}

export async function deletePattern(id: string): Promise<void> {
  const pattern = await patternsRepo.findById(id);
  if (!pattern) {
    throw new Error(`Pattern with id ${id} not found`);
  }
  // Check if any line schedules use this pattern
  const usedBy = await lineSchedulesRepo.count({ patternId: id } as Filter<LineSchedule>);
  if (usedBy > 0) {
    throw new Error(`Pattern is used by ${usedBy} line schedule(s)`);
  }
  await patternsRepo.deleteById(id);
}

// Line Schedule CRUD operations
export async function getLineSchedules(): Promise<LineSchedule[]> {
  return lineSchedulesRepo.findAll();
}

export async function getLineSchedule(id: string): Promise<LineSchedule | undefined> {
  return lineSchedulesRepo.findById(id);
}

export async function getLineScheduleByLine(lineId: string): Promise<LineSchedule | undefined> {
  return lineSchedulesRepo.findOne({ lineId } as Filter<LineSchedule>);
}

export async function createLineSchedule(scheduleData: Omit<LineSchedule, 'id'>): Promise<LineSchedule> {
  // Check if a schedule already exists for this line
  const existing = await lineSchedulesRepo.findOne({
    lineId: scheduleData.lineId,
  } as Filter<LineSchedule>);
  if (existing) {
    throw new Error(`A schedule already exists for line ${scheduleData.lineId}`);
  }

  const schedule: LineSchedule = { id: generateId(), ...scheduleData };
  return lineSchedulesRepo.insertOne(schedule);
}

export async function updateLineSchedule(
  id: string,
  updates: Partial<Omit<LineSchedule, 'id'>>
): Promise<LineSchedule> {
  const updated = await lineSchedulesRepo.updateById(id, updates);
  if (!updated) {
    throw new Error(`Line schedule with id ${id} not found`);
  }
  return updated;
}

export async function deleteLineSchedule(id: string): Promise<void> {
  const deleted = await lineSchedulesRepo.deleteById(id);
  if (!deleted) {
    throw new Error(`Line schedule with id ${id} not found`);
  }
}

// Utility function to get schedule with pattern resolved
export async function getLineScheduleWithPattern(
  id: string
): Promise<{ schedule: LineSchedule; pattern: OperatingPattern } | undefined> {
  const schedule = await getLineSchedule(id);
  if (!schedule) return undefined;

  const pattern = await getPattern(schedule.patternId);
  if (!pattern) return undefined;

  return { schedule, pattern };
}
