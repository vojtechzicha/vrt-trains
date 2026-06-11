// Server-side password gate for the admin area.
//
// The public site (timetables, departure boards, line/station views) is open.
// The /admin pages and the /api/admin/* mutation endpoints are gated: setting
// APP_PASSWORD turns on a password prompt and nothing under /admin is served
// without a valid session.
//
// Design (mirrors github.com/vojtechzicha/toggl-track-quick-view):
//  - The password is NEVER stored — not on the client, not on the server beyond
//    the env var the operator set. We only ever compare against it.
//  - Sessions are stateless, signed tokens (HMAC), so there's nothing to persist
//    server-side and any number of serverless instances validate them.
//  - The HMAC signing key is derived FROM the password, so rotating APP_PASSWORD
//    instantly invalidates every issued session — no separate secret to manage.
//  - All comparisons are constant-time.
//
// Implemented with the Web Crypto API (async) rather than node:crypto so the
// exact same module runs in both the Node.js runtime (login route) and the Edge
// runtime (middleware), where the session is verified on every admin request.

// How long an issued session stays valid. A device is asked for the password at
// most once per this window.
export const SESSION_TTL_MS = 7 * 24 * 3600 * 1000; // 7 days

// Name of the cookie carrying the signed session token.
export const SESSION_COOKIE = 'vrt_session';

// Domain-separation salt so the derived signing key is specific to this use.
const KEY_SALT = 'vrt-auth-v1';

const encoder = new TextEncoder();

/** The gate is active only when a password is configured. */
export function gateEnabled(): boolean {
  return !!process.env.APP_PASSWORD;
}

async function hmac(key: Uint8Array, message: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key as BufferSource,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(message));
  return new Uint8Array(sig);
}

// Signing key = HMAC(salt, password). One-way: a leaked token can't reveal the
// password, and a token can't be forged without knowing the password.
async function signingKey(): Promise<Uint8Array> {
  return hmac(encoder.encode(KEY_SALT), process.env.APP_PASSWORD || '');
}

function base64url(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function sign(payload: string): Promise<string> {
  return base64url(await hmac(await signingKey(), payload));
}

/** Constant-time string comparison. */
function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** Issue a fresh session token of the form `<exp>.<sig>`. */
export async function issueToken(now = Date.now()): Promise<{ token: string; exp: number }> {
  const exp = now + SESSION_TTL_MS;
  const payload = String(exp);
  return { token: `${payload}.${await sign(payload)}`, exp };
}

/** True iff `token` is well-formed, unexpired, and correctly signed. */
export async function verifyToken(
  token: string | null | undefined,
  now = Date.now()
): Promise<boolean> {
  if (!token) return false;
  const dot = token.indexOf('.');
  if (dot <= 0 || dot === token.length - 1) return false;
  const payload = token.slice(0, dot);
  const sig = token.slice(dot + 1);
  const exp = Number(payload);
  if (!Number.isFinite(exp) || exp <= now) return false;
  return timingSafeEqual(sig, await sign(payload));
}

/** Constant-time password check. Digests first so length never leaks. */
export async function verifyPassword(input: string | null | undefined): Promise<boolean> {
  const expected = process.env.APP_PASSWORD || '';
  if (!expected || !input) return false;
  const a = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(input))));
  const b = base64url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', encoder.encode(expected)))
  );
  return timingSafeEqual(a, b);
}
