'use client';

import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { createTranslator, type AdminLocale, type AdminMessages, type Translate } from './i18n';

const Ctx = createContext<{ t: Translate; locale: AdminLocale; storeName: string } | null>(null);

export function AdminI18nProvider({
  locale,
  messages,
  storeName = '',
  children,
}: {
  locale: AdminLocale;
  messages: AdminMessages;
  /** The shop's name, for previews that show how titles look in Google. */
  storeName?: string;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ t: createTranslator(locale, messages), locale, storeName }),
    [locale, messages, storeName],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAdminT(): Translate {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAdminT must be used inside <AdminI18nProvider>');
  return v.t;
}

export function useAdminLocale(): AdminLocale {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAdminLocale must be used inside <AdminI18nProvider>');
  return v.locale;
}

export function useAdminStoreName(): string {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAdminStoreName must be used inside <AdminI18nProvider>');
  return v.storeName;
}
