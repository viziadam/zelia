import type { AdminRole } from '@/domain/admin-permissions';

type Mfa = 'ok' | 'setup';

declare module 'next-auth' {
  interface User {
    role?: AdminRole;
    locale?: 'hu' | 'en';
    mfa?: Mfa;
  }
  interface Session {
    adminId: string;
    role: AdminRole;
    locale: 'hu' | 'en';
    mfa: Mfa;
  }
}

declare module '@auth/core/jwt' {
  interface JWT {
    adminId?: string;
    role?: AdminRole;
    locale?: 'hu' | 'en';
    mfa?: Mfa;
  }
}
