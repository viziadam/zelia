import type { AdminRole } from '@/domain/admin-permissions';

type Mfa = 'ok' | 'setup';

declare module 'next-auth' {
  interface User {
    role?: AdminRole;
    locale?: 'hu' | 'en';
    mfa?: Mfa;
  }
  interface Session {
    /** Set by the customer Auth.js instance only. */
    customerId?: string;
    adminId: string;
    role: AdminRole;
    locale: 'hu' | 'en';
    mfa: Mfa;
  }
}

declare module '@auth/core/jwt' {
  interface JWT {
    customerId?: string;
    adminId?: string;
    role?: AdminRole;
    locale?: 'hu' | 'en';
    mfa?: Mfa;
  }
}
