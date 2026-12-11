import { NextResponse, type NextRequest } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { routing } from '@/i18n/routing';
import { findRedirect } from '@/server/seo/redirects';

const intl = createMiddleware(routing);

export default async function proxy(request: NextRequest) {
  // Admin-managed redirects (SPEC 10: 301 manager) run before locale routing.
  const hit = await findRedirect(request.nextUrl.pathname);
  if (hit) {
    const target = new URL(hit.toPath, request.url);
    return NextResponse.redirect(target, hit.statusCode);
  }
  return intl(request);
}

export const config = {
  // Everything except API, Next internals, admin, dev pages and files with an extension.
  matcher: ['/((?!api|admin|dev|_next|_vercel|.*\\..*).*)'],
};
