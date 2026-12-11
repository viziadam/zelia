import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { cache } from 'react';
import { verifyCustomerLogin } from '@/server/account/customer';
import { prisma } from '@/server/db';
import { RateLimiter } from '@/server/rate-limit';

const loginLimiter = new RateLimiter(10, 10 * 60_000);
const SESSION_DAYS = 30;
const secure = process.env.NODE_ENV === 'production';

/**
 * Customer authentication: a separate Auth.js instance with its own cookies. The JWT salt is the cookie
 * name, so an admin token can never be read as a customer session or the other way round.
 */
export const {
  handlers,
  auth: customerAuth,
  signIn: customerSignIn,
  signOut: customerSignOut,
} = NextAuth({
  basePath: '/api/account/auth',
  trustHost: true,
  session: { strategy: 'jwt', maxAge: SESSION_DAYS * 24 * 3600 },
  cookies: {
    sessionToken: {
      name: secure ? '__Secure-customer.session' : 'customer.session',
      options: { httpOnly: true, sameSite: 'lax', path: '/', secure },
    },
    csrfToken: {
      name: secure ? '__Host-customer.csrf' : 'customer.csrf',
      options: { httpOnly: true, sameSite: 'lax', path: '/', secure },
    },
    callbackUrl: {
      name: secure ? '__Secure-customer.callback' : 'customer.callback',
      options: { sameSite: 'lax', path: '/', secure },
    },
  },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(credentials, request) {
        const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
        const email = String(credentials?.email ?? '')
          .trim()
          .toLowerCase();
        const password = String(credentials?.password ?? '');
        if (!email || !password) return null;
        // Per address and per client: slows down guessing one account and spraying many.
        if (!loginLimiter.allow(`ip:${ip}`) || !loginLimiter.allow(`email:${email}`)) return null;
        const customer = await verifyCustomerLogin(email, password);
        return customer ? { id: customer.id, email: customer.email } : null;
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) token.customerId = user.id;
      return token;
    },
    session({ session, token }) {
      session.customerId = token.customerId;
      return session;
    },
  },
});

/**
 * The signed-in customer, or null. Re-reads the row each request (cached per request), so a deleted or
 * anonymised account loses access at once even though its JWT is still valid.
 */
export const getCurrentCustomer = cache(async () => {
  const session = await customerAuth();
  const id = session?.customerId;
  if (!id) return null;
  const customer = await prisma.customer.findUnique({ where: { id } });
  return customer && !customer.anonymizedAt ? customer : null;
});
