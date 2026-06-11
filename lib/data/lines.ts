import { Line } from '@/types';
import { Filter } from 'mongodb';
import { generateId } from './helpers';
import { deleteVariantsByLine } from './variants';
import { deleteTimetablesByVariant } from './timetables';
import { linesRepo } from '@/lib/db/collections';

export async function getLines(): Promise<Line[]> {
  const lines = await linesRepo.findAll();
  // Sort by name with natural ordering (Ex1 before Ex11)
  return lines.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );
}

export async function getLine(id: string): Promise<Line | undefined> {
  return linesRepo.findById(id);
}

export async function getLineByIdentifier(identifier: string): Promise<Line | undefined> {
  return linesRepo.findOne({ identifier } as Filter<Line>);
}

export async function createLine(data: Omit<Line, 'id'>): Promise<Line> {
  const line: Line = { id: generateId(), ...data };
  return linesRepo.insertOne(line);
}

export async function updateLine(id: string, updates: Partial<Omit<Line, 'id'>>): Promise<Line> {
  const updated = await linesRepo.updateById(id, updates);
  if (!updated) {
    throw new Error(`Line with id ${id} not found`);
  }
  return updated;
}

export async function deleteLine(id: string): Promise<void> {
  const line = await linesRepo.findById(id);
  if (!line) {
    throw new Error(`Line with id ${id} not found`);
  }

  // Cascade delete: first delete timetables for all variants, then variants
  const deletedVariantIds = await deleteVariantsByLine(id);
  for (const variantId of deletedVariantIds) {
    await deleteTimetablesByVariant(variantId);
  }

  await linesRepo.deleteById(id);
}
