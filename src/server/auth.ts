import NextAuth, { CredentialsSignin } from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import { verifyAdminLogin } from './admin-login';
import { RateLimiter } from './rate-limit';

class LockedSignin extends CredentialsSignin {
  code = 'locked';
}
class RateLimitedSignin extends CredentialsSignin {
  code = 'rate';
}

const loginLimiter = new RateLimiter(10, 10 * 60_000);
const SESSION_HOURS = 8;
const secure = process.env.NODE_ENV === 'production';

/** Admin authentication (separate Auth.js instance and cookie from the customer accounts). */
export const {
  handlers,
  auth,
  signIn,
  signOut,
  unstable_update: updateSession,
} = NextAuth({
  basePath: '/api/admin/auth',
  trustHost: true,
  session: { strategy: 'jwt', maxAge: SESSION_HOURS * 3600 },
  pages: { signIn: '/admin/login' },
  cookies: {
    sessionToken: {
      name: secure ? '__Secure-admin.session' : 'admin.session',
      options: { httpOnly: true, sameSite: 'lax', path: '/', secure },
    },
    csrfToken: {
      name: secure ? '__Host-admin.csrf' : 'admin.csrf',
      options: { httpOnly: true, sameSite: 'lax', path: '/', secure },
    },
    callbackUrl: {
      name: secure ? '__Secure-admin.callback' : 'admin.callback',
      options: { sameSite: 'lax', path: '/', secure },
    },
  },
  providers: [
    Credentials({
      credentials: { email: {}, password: {}, code: {} },
      async authorize(credentials, request) {
        const ip = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? null;
        if (!loginLimiter.allow(ip ?? 'unknown')) throw new RateLimitedSignin();
        const email = String(credentials?.email ?? '');
        const password = String(credentials?.password ?? '');
        if (!email || !password) return null;
        const result = await verifyAdminLogin(
          { email, password, code: String(credentials?.code ?? '') },
          ip,
        );
        if (!result.ok) {
          if (result.reason === 'locked') throw new LockedSignin();
          return null;
        }
        const a = result.admin;
        return {
          id: a.id,
          email: a.email,
          name: a.name,
          role: a.role,
          locale: a.locale,
          mfa: a.mfa,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user, trigger, session }) {
      if (user) {
        token.adminId = user.id;
        token.role = user.role;
        token.locale = user.locale;
        token.mfa = user.mfa;
      }
      if (trigger === 'update' && session && typeof session === 'object') {
        const s = session as { mfa?: 'ok' | 'setup'; locale?: 'hu' | 'en' };
        if (s.mfa) token.mfa = s.mfa;
        if (s.locale) token.locale = s.locale;
      }
      return token;
    },
    session({ session, token }) {
      session.adminId = token.adminId ?? '';
      session.role = token.role ?? 'OPERATOR';
      session.locale = token.locale ?? 'hu';
      session.mfa = token.mfa ?? 'setup';
      return session;
    },
  },
});
