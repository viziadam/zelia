import { getTranslations } from 'next-intl/server';
import { formatMoney, type Locale } from '@/domain/money';
import { activeTiers, type VolumeTier } from '@/domain/volume-discount';

/** The volume-discount table on the product page: spend more in the cart, get a percentage off. */
export async function VolumeBands({ tiers, locale }: { tiers: VolumeTier[]; locale: Locale }) {
  const active = activeTiers(tiers);
  if (active.length === 0) return null;
  const t = await getTranslations('product.volume');
  return (
    <section
      aria-labelledby="volume-bands-title"
      data-testid="volume-bands"
      className="rounded-md border border-border-subtle bg-surface-sand p-3"
    >
      <h2 id="volume-bands-title" className="text-body-sm font-semibold">
        {t('title')}
      </h2>
      <p className="text-caption text-text-muted">{t('note')}</p>
      <ul className="mt-2 flex flex-col gap-1 text-body-sm">
        {active.map((tier) => (
          <li key={tier.minCartBani} className="flex justify-between gap-4">
            <span>{t('from', { amount: formatMoney(tier.minCartBani, locale) })}</span>
            <span className="font-medium tabular-nums">−{tier.percentBps / 100}%</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
