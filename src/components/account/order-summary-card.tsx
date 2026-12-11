import Image from 'next/image';
import { getTranslations } from 'next-intl/server';
import { PlaceholderImage } from '@/components/shop/placeholder-image';
import { Badge } from '@/components/ui/badge';
import { formatMoney, type Locale } from '@/domain/money';
import { Link } from '@/i18n/navigation';

export type OrderSummary = {
  publicId: string;
  number: number;
  status: string;
  totalBani: number;
  placedAt: Date;
  trackingUrl: string | null;
  items: { name: string; imageUrl: string | null; quantity: number }[];
};

/** One order in the account lists: number, date, status, a few thumbnails and the total. */
export async function OrderSummaryCard({ order, locale }: { order: OrderSummary; locale: Locale }) {
  const t = await getTranslations('account.orders');
  const date = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Europe/Bucharest',
  }).format(order.placedAt);
  const shown = order.items.slice(0, 4);
  const hidden = order.items.length - shown.length;
  const tracking =
    order.trackingUrl && /^https?:\/\//i.test(order.trackingUrl) ? order.trackingUrl : null;
  return (
    <li className="flex flex-col gap-3 rounded-lg border border-border-subtle bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium">{t('orderNumber', { number: order.number })}</p>
          <p className="text-body-sm text-text-muted">{t('placedOn', { date })}</p>
        </div>
        <Badge>{t(`status.${order.status}`)}</Badge>
      </div>
      <div className="flex items-center gap-2">
        {shown.map((item, i) => (
          <div
            key={i}
            className="relative size-14 shrink-0 overflow-hidden rounded-md bg-surface-sand"
            title={item.name}
          >
            {item.imageUrl ? (
              <Image
                src={item.imageUrl}
                alt={item.name}
                fill
                sizes="56px"
                className="object-cover"
              />
            ) : (
              <PlaceholderImage />
            )}
          </div>
        ))}
        {hidden > 0 ? (
          <span className="text-body-sm text-text-muted">{t('moreItems', { count: hidden })}</span>
        ) : null}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-body-sm">
          <span className="text-text-muted">{t('total')}: </span>
          <span className="font-semibold">{formatMoney(order.totalBani, locale)}</span>
        </p>
        <div className="flex items-center gap-4 text-body-sm">
          {tracking ? (
            <a href={tracking} target="_blank" rel="noopener noreferrer" className="underline">
              {t('track')}
            </a>
          ) : null}
          <Link
            href={{ pathname: '/account/orders/[publicId]', params: { publicId: order.publicId } }}
            className="font-medium underline"
          >
            {t('view')}
          </Link>
        </div>
      </div>
    </li>
  );
}
