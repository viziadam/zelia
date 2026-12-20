import { NextRequest, NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';
import { buildCsp, newNonce } from '@/domain/csp';
import { routing } from '@/i18n/routing';
import { findRedirect } from '@/server/seo/redirects';
import { findRemovedProduct } from '@/server/seo/removed-products';

const intl = createMiddleware(routing);

/** Admin, API and developer pages are not translated storefront pages: no locale routing, no 301 manager. */
const NON_STOREFRONT = /^\/(admin|api|dev)(\/|$)/;

export default async function proxy(request: NextRequest) {
  // A fresh nonce per request: the policy only lets scripts with this nonce run. Next reads it from the
  // request's CSP header and puts it on its own scripts while rendering (the pages are dynamic).
  const nonce = newNonce();
  const csp = buildCsp({ nonce, dev: process.env.NODE_ENV === 'development' });
  const headers = new Headers(request.headers);
  headers.set('x-nonce', nonce);
  headers.set('Content-Security-Policy', csp);
  // The 404 page reads the requested address from here to log it (S5.3).
  headers.set('x-pathname', request.nextUrl.pathname);
  const withNonce = new NextRequest(request, { headers });

  let response: NextResponse;
  const path = request.nextUrl.pathname;
  if (NON_STOREFRONT.test(path)) {
    response = NextResponse.next({ request: { headers } });
  } else {
    // Admin-managed redirects (SPEC 10: 301 manager) run before locale routing.
    const hit = await findRedirect(path);
    // An archived product's address answers 301 (its category) or 410, so the index drops it cleanly.
    const removed = hit ? null : await findRemovedProduct(path);
    if (hit) {
      response = NextResponse.redirect(new URL(hit.toPath, request.url), hit.statusCode);
    } else if (removed?.status === 301) {
      response = NextResponse.redirect(new URL(removed.toPath, request.url), 301);
    } else if (removed) {
      response = new NextResponse('Gone', {
        status: 410,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    } else {
      response = intl(withNonce);
    }
  }
  response.headers.set('Content-Security-Policy', csp);
  return response;
}

export const config = {
  // Pages only (not API routes, Next internals, files with an extension). Prefetches must pass through too: the
  // locale routing (`/` → `/ro`) has to run for them as well, or they never get an answer.
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
