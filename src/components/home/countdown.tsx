'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';
import { CountdownChips } from '@/components/shop/commerce-bits';
import { countdownParts } from '@/domain/countdown';

/** "Ends in 02 d 14 h 36 m"; ticks every 30 s. `nowIso` is the server time so SSR and hydration agree. */
export function Countdown({ endsAtIso, nowIso }: { endsAtIso: string; nowIso: string }) {
  const t = useTranslations('home.countdown');
  const [now, setNow] = useState(() => new Date(nowIso));
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);
  const p = countdownParts(new Date(endsAtIso), now);
  if (!p) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  const parts = [
    ...(p.days > 0 ? [t('d', { n: pad(p.days) })] : []),
    t('h', { n: pad(p.hours) }),
    t('m', { n: pad(p.minutes) }),
  ];
  return <CountdownChips caption={t('caption')} parts={parts} />;
}
