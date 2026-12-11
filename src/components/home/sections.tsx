import { ArrowRight, RotateCcw, ShieldCheck, Truck, Wallet } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import { NewsletterForm } from '@/components/newsletter/newsletter-form';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import { ProductCard } from '@/components/shop/product-card';
import { buttonClasses } from '@/components/ui/button';
import type { Locale } from '@/domain/money';
import { Link } from '@/i18n/navigation';
import type { HomeBlockView } from '@/server/home';
import { Countdown } from './countdown';

type Block<T extends HomeBlockView['type']> = Extract<HomeBlockView, { type: T }>;

export async function CategoryTiles({ block }: { block: Block<'category_tiles'> }) {
  const t = await getTranslations('home');
  return (
    <section aria-label={t('tilesLabel')} className="container-shop py-8 md:py-12">
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-4 md:gap-4">
        {block.tiles.map((tile) => (
          <li key={tile.key}>
            <Link href={tile.href} className="group block">
              <div className="aspect-[4/5] overflow-hidden rounded-lg bg-surface-sand p-[14%] transition-colors duration-base group-hover:bg-border-subtle">
                <PlaceholderImage kind={tile.kind} />
              </div>
              <span className="mt-3 flex items-center justify-between gap-2 text-body-sm font-semibold">
                {tile.name}
                <ArrowRight
                  aria-hidden
                  strokeWidth={1.5}
                  className="size-4 transition-transform duration-base group-hover:translate-x-1"
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export async function ProductRow({
  block,
  locale,
  nowIso,
}: {
  block: Block<'new_products' | 'promotions'>;
  locale: Locale;
  nowIso: string;
}) {
  const headingId = `home-${block.id}`;
  return (
    <section aria-labelledby={headingId} className="container-shop py-8 md:py-12">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <h2 id={headingId} className="text-h2">
            {block.title}
          </h2>
          {block.countdownEndsAt ? (
            <Countdown endsAtIso={block.countdownEndsAt} nowIso={nowIso} />
          ) : null}
        </div>
        {block.href && block.viewAll ? (
          <Link href={block.href} className="text-body-sm underline underline-offset-4">
            {block.viewAll}
          </Link>
        ) : null}
      </div>
      <ul className="grid grid-cols-2 gap-x-3 gap-y-8 md:gap-x-4 lg:grid-cols-4">
        {block.cards.map((c) => (
          <li key={c.id}>
            <ProductCard product={c} locale={locale} />
          </li>
        ))}
      </ul>
    </section>
  );
}

export async function TravelGuide({ block }: { block: Block<'travel_guide'> }) {
  const t = await getTranslations('home.travel');
  return (
    <section aria-labelledby={`home-${block.id}`} className="bg-accent-pine-soft py-10 md:py-14">
      <div className="container-shop grid items-center gap-8 md:grid-cols-2 md:gap-12">
        <div className="flex flex-col items-start gap-3">
          {block.eyebrow ? <p className="text-eyebrow text-accent-pine">{block.eyebrow}</p> : null}
          <h2 id={`home-${block.id}`} className="text-h2">
            {block.title}
          </h2>
          {block.text ? <p className="max-w-md text-text-muted">{block.text}</p> : null}
          {block.href ? (
            <Link
              href={block.href}
              className={buttonClasses({
                size: 'lg',
                className: 'mt-3 bg-accent-pine hover:bg-accent-pine',
              })}
            >
              {block.cta}
            </Link>
          ) : null}
        </div>
        <div className="rounded-lg bg-surface p-4 shadow-sm md:p-6">
          <table className="w-full text-body-sm">
            <caption className="sr-only">{t('allowed')}</caption>
            <thead className="sr-only">
              <tr>
                <th scope="col">{block.title}</th>
                <th scope="col">{t('bagType')}</th>
                <th scope="col">{t('allowed')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {block.airlines.map((a) => (
                <tr key={a.name + a.bagType}>
                  <th scope="row" className="py-3 pr-3 text-left font-medium">
                    {a.name}
                    <span className="block text-caption font-normal text-text-muted">
                      {a.bagType}
                    </span>
                  </th>
                  <td className="py-3 text-right tabular-nums">{a.size}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}

const USP_ICONS = { truck: Truck, return: RotateCcw, wallet: Wallet, shield: ShieldCheck } as const;

export async function UspBar({ block }: { block: Block<'usp'> }) {
  const t = await getTranslations('home');
  return (
    <section
      aria-label={t('uspLabel')}
      className="border-y border-border-subtle bg-surface py-6 md:py-8"
    >
      <ul className="container-shop grid grid-cols-2 gap-x-4 gap-y-6 md:grid-cols-4">
        {block.items.map((item) => {
          const Icon = USP_ICONS[item.icon as keyof typeof USP_ICONS] ?? ShieldCheck;
          return (
            <li key={item.title} className="flex items-start gap-3">
              <Icon aria-hidden strokeWidth={1.5} className="mt-0.5 size-6 shrink-0" />
              <div>
                <p className="text-body-sm font-semibold">{item.title}</p>
                <p className="text-caption text-text-muted">{item.text}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The sign-up strip (double opt-in); the headline and text come from the block editor. */
export function NewsletterBlock({ block }: { block: Block<'newsletter'> }) {
  return (
    <section aria-labelledby={`home-${block.id}`} className="bg-surface-sand py-10 md:py-14">
      <div className="container-shop grid items-center gap-6 md:grid-cols-2 md:gap-12">
        <div className="flex flex-col gap-2">
          <h2 id={`home-${block.id}`} className="text-h2">
            {block.title}
          </h2>
          {block.text ? <p className="max-w-md text-text-muted">{block.text}</p> : null}
        </div>
        <NewsletterForm source="homepage" />
      </div>
    </section>
  );
}
