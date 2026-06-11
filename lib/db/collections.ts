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
import { COLLECTIONS } from './indexes';

export { COLLECTIONS } from './indexes';

export const stationsRepo = new Repository<Station>(COLLECTIONS.stations);
export const linesRepo = new Repository<Line>(COLLECTIONS.lines);
export const variantsRepo = new Repository<Variant>(COLLECTIONS.variants);
export const timetablesRepo = new Repository<Timetable>(COLLECTIONS.timetables);
export const routesRepo = new Repository<RouteCorridor>(COLLECTIONS.routes);
export const patternsRepo = new Repository<OperatingPattern>(COLLECTIONS.patterns);
export const lineSchedulesRepo = new Repository<LineSchedule>(COLLECTIONS.lineSchedules);
