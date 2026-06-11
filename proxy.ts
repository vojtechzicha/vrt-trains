import { NextRequest, NextResponse } from 'next/server';
import { gateEnabled, verifyToken, SESSION_COOKIE } from '@/lib/serverAuth';

// Gate the admin UI and its mutation endpoints. The public site is untouched.
// (Next.js "proxy" — formerly the "middleware" file convention.)
export const config = {
  matcher: ['/admin', '/admin/:path*', '/api/admin/:path*'],
};

export async function proxy(req: NextRequest) {
  // No password configured -> gate disabled, everything is open.
  if (!gateEnabled()) return NextResponse.next();

  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (await verifyToken(token)) return NextResponse.next();

  // Unauthenticated. API callers get a 401; browsers go to the login page.
  if (req.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const loginUrl = new URL('/login', req.url);
  loginUrl.searchParams.set('from', req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(loginUrl);
}
