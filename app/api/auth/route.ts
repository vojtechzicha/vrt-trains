// Password gate login endpoint.
//
// POST { password } -> sets the session cookie and returns { ok, exp }, or 401
// on a wrong password. DELETE clears the cookie (logout). The password is
// checked (constant-time) against APP_PASSWORD and immediately discarded; only
// the signed session token is persisted, in an httpOnly cookie. See
// lib/serverAuth.ts.

import { NextRequest } from 'next/server';
import { cookies } from 'next/headers';
import {
  gateEnabled,
  verifyPassword,
  issueToken,
  SESSION_COOKIE,
  SESSION_TTL_MS,
} from '@/lib/serverAuth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Best-effort in-memory brute-force throttle. A correct password resets it.
// Per server instance, so it's not airtight across a fanned-out serverless
// deploy — a strong APP_PASSWORD is the real defense.
let consecutiveFailures = 0;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function POST(req: NextRequest) {
  if (!gateEnabled()) {
    return Response.json({ error: 'Password gate is not enabled.' }, { status: 400 });
  }

  let password = '';
  try {
    const body = await req.json();
    if (typeof body?.password === 'string') password = body.password;
  } catch {
    /* malformed body -> treated as a failed attempt below */
  }

  if (!(await verifyPassword(password))) {
    consecutiveFailures += 1;
    await sleep(Math.min(consecutiveFailures * 250, 5000));
    return Response.json({ error: 'Incorrect password.' }, { status: 401 });
  }

  consecutiveFailures = 0;
  const { token, exp } = await issueToken();

  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });

  return Response.json({ ok: true, exp });
}

export async function DELETE() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
