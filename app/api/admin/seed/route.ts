import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'crypto';
import { seedDatabase, SeedData } from '@/lib/db/seed';
import { COLLECTIONS } from '@/lib/db/collections';

// Import the seed JSON directly so it is bundled into the function. Reading
// the files from disk at runtime is unreliable on serverless platforms.
import stationsJson from '@/data/stations.json';
import linesJson from '@/data/lines.json';
import variantsJson from '@/data/variants.json';
import timetablesJson from '@/data/timetables.json';
import routesJson from '@/data/routes.json';
import lineSchedulesJson from '@/data/lineSchedules.json';

export const runtime = 'nodejs';

function buildDatasets(): SeedData {
  return {
    [COLLECTIONS.stations]: stationsJson.stations,
    [COLLECTIONS.lines]: linesJson.lines,
    [COLLECTIONS.variants]: variantsJson.variants,
    [COLLECTIONS.timetables]: timetablesJson.timetables,
    [COLLECTIONS.routes]: routesJson.routes,
    [COLLECTIONS.patterns]: lineSchedulesJson.patterns,
    [COLLECTIONS.lineSchedules]: lineSchedulesJson.lineSchedules,
  };
}

function constantTimeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function isTruthy(value: string | null): boolean {
  return value !== null && ['1', 'true', 'yes'].includes(value.toLowerCase());
}

async function handle(request: NextRequest): Promise<NextResponse> {
  const secret = process.env.SEED_SECRET;
  if (!secret) {
    return NextResponse.json(
      { error: 'SEED_SECRET is not configured on the server.' },
      { status: 500 }
    );
  }

  const provided =
    request.nextUrl.searchParams.get('secret') ?? request.headers.get('x-seed-secret');
  if (!provided || !constantTimeEqual(provided, secret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const force = isTruthy(request.nextUrl.searchParams.get('force'));
    const result = await seedDatabase(buildDatasets(), { force });
    // 409 Conflict when we declined to overwrite an already-populated database.
    return NextResponse.json(result, { status: result.seeded ? 200 : 409 });
  } catch (error) {
    console.error('Seed failed:', error);
    const message = error instanceof Error ? error.message : 'Seed failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

// GET is supported so the endpoint can be triggered once from a browser.
export async function GET(request: NextRequest) {
  return handle(request);
}

export async function POST(request: NextRequest) {
  return handle(request);
}
