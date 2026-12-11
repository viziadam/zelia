import createMiddleware from 'next-intl/middleware';
import { routing } from '@/i18n/routing';

export default createMiddleware(routing);

export const config = {
  // Everything except API, Next internals, admin, dev pages and files with an extension.
  matcher: ['/((?!api|admin|dev|_next|_vercel|.*\\..*).*)'],
};
