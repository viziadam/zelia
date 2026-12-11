import type { ReactNode } from 'react';
import { AccountNav, MobileLogout } from '@/components/account/account-nav';
import { loadLoyaltyConfig } from '@/server/loyalty';

export default async function AccountLayout({ children }: { children: ReactNode }) {
  const loyalty = (await loadLoyaltyConfig()).enabled;
  return (
    <div className="container-shop grid grid-cols-1 gap-6 pt-4 pb-12 md:pt-8 lg:grid-cols-[14rem_1fr] lg:gap-10">
      <aside>
        <AccountNav loyalty={loyalty} />
      </aside>
      <div className="min-w-0">
        {children}
        <div className="mt-8">
          <MobileLogout />
        </div>
      </div>
    </div>
  );
}
