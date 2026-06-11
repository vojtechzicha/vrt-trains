import { RouteCorridor, RoutePath, Variant } from '@/types';
import { Filter } from 'mongodb';
import { generateId } from './helpers';
import { routesRepo, variantsRepo } from '@/lib/db/collections';

// Filter matching any variant that references the given route.
function refsRoute(routeId: string): Filter<Variant> {
  return { 'routeRefs.routeId': routeId } as Filter<Variant>;
}

// Basic CRUD operations

export async function getRoutes(): Promise<RouteCorridor[]> {
  const routes = await routesRepo.findAll();
  // Always sort routes by name
  return routes.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getRoute(id: string): Promise<RouteCorridor | undefined> {
  return routesRepo.findById(id);
}

export async function createRoute(
  data: Omit<RouteCorridor, 'id' | 'createdAt' | 'updatedAt'>
): Promise<RouteCorridor> {
  const now = new Date().toISOString();

  // Generate IDs for paths if not provided
  const pathsWithIds: RoutePath[] = data.paths.map((p) => ({
    ...p,
    id: p.id || generateId(),
  }));

  const route: RouteCorridor = {
    id: generateId(),
    ...data,
    paths: pathsWithIds,
    createdAt: now,
    updatedAt: now,
  };

  return routesRepo.insertOne(route);
}

export async function updateRoute(
  id: string,
  updates: Partial<Omit<RouteCorridor, 'id' | 'createdAt'>>
): Promise<RouteCorridor> {
  // Generate IDs for new paths
  const normalized: Partial<RouteCorridor> = { ...updates };
  if (normalized.paths) {
    normalized.paths = normalized.paths.map((p) => ({
      ...p,
      id: p.id || generateId(),
    }));
  }
  normalized.updatedAt = new Date().toISOString();

  const updated = await routesRepo.updateById(id, normalized);
  if (!updated) {
    throw new Error(`Route with id ${id} not found`);
  }
  return updated;
}

export async function deleteRoute(id: string): Promise<void> {
  // Check if route is referenced by any variant
  const isReferenced = await isRouteReferenced(id);
  if (isReferenced) {
    throw new Error('Cannot delete route: it is referenced by one or more variants');
  }

  const deleted = await routesRepo.deleteById(id);
  if (!deleted) {
    throw new Error(`Route with id ${id} not found`);
  }
}

// Query operations

export async function getRoutesByStation(stationId: string): Promise<RouteCorridor[]> {
  const routes = await routesRepo.find({
    'paths.stops.stationId': stationId,
  } as Filter<RouteCorridor>);
  return routes.sort((a, b) => a.name.localeCompare(b.name));
}

export async function getRoutePath(
  routeId: string,
  pathId: string
): Promise<RoutePath | undefined> {
  const route = await getRoute(routeId);
  if (!route) return undefined;
  return route.paths.find((p) => p.id === pathId);
}

// Reference checking

export async function isRouteReferenced(routeId: string): Promise<boolean> {
  const count = await variantsRepo.count(refsRoute(routeId));
  return count > 0;
}

export async function getVariantsReferencingRoute(routeId: string): Promise<Variant[]> {
  return variantsRepo.find(refsRoute(routeId));
}

// Sync operations

export async function flagVariantsOutOfSync(routeId: string): Promise<number> {
  return variantsRepo.updateMany(refsRoute(routeId), { outOfSync: true });
}

export async function clearVariantOutOfSync(variantId: string): Promise<void> {
  await variantsRepo.updateById(variantId, { outOfSync: false });
}

export async function getOutOfSyncVariants(): Promise<Variant[]> {
  return variantsRepo.find({ outOfSync: true } as Filter<Variant>);
}

export async function clearAllOutOfSync(): Promise<number> {
  return variantsRepo.updateMany({ outOfSync: true } as Filter<Variant>, { outOfSync: false });
}

// Path lock checking (structural changes)

export async function isPathLocked(routeId: string, pathId: string): Promise<boolean> {
  const count = await variantsRepo.count({
    routeRefs: { $elemMatch: { routeId, pathId } },
  } as Filter<Variant>);
  return count > 0;
}
