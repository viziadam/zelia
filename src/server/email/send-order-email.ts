import type { Prisma } from '@/generated/prisma/client';
import {
  renderOrderEmail,
  type OrderEmailContext,
  type OrderEmailData,
  type OrderEmailKind,
} from '@/domain/order-email';
import { DEFAULT_LOCALE, routing, type AppLocale } from '@/i18n/routing';
import { getBrandName, getSiteUrl } from '@/lib/shop-settings';
import { prisma } from '@/server/db';
import { STATIC_PAGE_SLUGS } from '@/data/static-pages';
import tokens from '../../../design-tokens.json';
import { getEmailTransport, getMailFrom } from './transport';
import roMessages from '../../../messages/email/ro.json';
import huMessages from '../../../messages/email/hu.json';
import enMessages from '../../../messages/email/en.json';

const CATALOGUES: Record<AppLocale, unknown> = { ro: roMessages, hu: huMessages, en: enMessages };

const lookup = (obj: unknown, path: string): string => {
  const v = path
    .split('.')
    .reduce<unknown>((o, k) => (o as Record<string, unknown> | null)?.[k], obj);
  return typeof v === 'string' ? v : path;
};

function translator(locale: AppLocale): OrderEmailContext['t'] {
  return (key, params = {}) =>
    lookup(CATALOGUES[locale], key).replace(/\{(\w+)\}/g, (_, k: string) =>
      String(params[k] ?? ''),
    );
}

const COLORS = {
  bg: tokens.color.bg.value,
  surface: tokens.color.surface.value,
  text: tokens.color.text.value,
  muted: tokens.color['text-muted'].value,
  border: tokens.color['border-subtle'].value,
  accent: tokens.color['accent-clay-text'].value,
};

/** Absolute URL of a static page (framework-free, so it also works outside a request, e.g. in the worker). */
const pageUrl = (locale: AppLocale, key: 'withdrawal' | 'returns'): string => {
  const segment = routing.pathnames['/pages/[slug]'][locale].replace(
    '[slug]',
    STATIC_PAGE_SLUGS[key][locale],
  );
  return getSiteUrl() + (locale === DEFAULT_LOCALE ? '' : `/${locale}`) + segment;
};

export type SendResult = 'sent' | 'skipped' | 'failed';

/**
 * Sends a transactional e-mail for an order in the customer's language and records the outcome as an
 * order event (type EMAIL). Confirmation and cancellation are sent at most once per order; the shipped
 * mail may be sent again (e.g. the tracking number changed) with `force`. Never throws: a mail problem
 * must not undo an order or a payment.
 */
export async function sendOrderEmail(
  orderRef: { orderId?: string; publicId?: string },
  kind: OrderEmailKind,
  opts: { force?: boolean } = {},
): Promise<SendResult> {
  let orderId = orderRef.orderId ?? null;
  try {
    const order = await prisma.order.findUnique({
      where: orderRef.orderId ? { id: orderRef.orderId } : { publicId: orderRef.publicId ?? '' },
      include: { items: { orderBy: { id: 'asc' } } },
    });
    if (!order) return 'failed';
    orderId = order.id;

    if (!opts.force && kind !== 'order_shipped') {
      const already = await prisma.orderEvent.findFirst({
        where: {
          orderId: order.id,
          type: 'EMAIL',
          AND: [
            { data: { path: ['kind'], equals: kind } },
            { data: { path: ['status'], equals: 'sent' } },
          ],
        },
        select: { id: true },
      });
      if (already) return 'skipped';
    }

    const locale = order.locale as AppLocale;
    const data: OrderEmailData = {
      locale,
      number: order.number,
      firstName: order.shipFirstName,
      paymentMethod: order.paymentMethod === 'CARD' ? 'CARD' : 'COD',
      paid: order.paymentStatus === 'PAID',
      items: order.items.map((i) => ({
        name: i.name,
        variantLabel: i.variantLabel,
        quantity: i.quantity,
        lineTotalBani: i.lineTotalBani,
      })),
      subtotalBani: order.subtotalBani,
      discountBani:
        order.promotionDiscountBani +
        order.volumeDiscountBani +
        order.couponDiscountBani +
        order.pointsDiscountBani,
      shippingBani: order.shippingBani,
      codFeeBani: order.codFeeBani,
      totalBani: order.totalBani,
      vatNote: order.vatNote,
      addressLines: [
        `${order.shipFirstName} ${order.shipLastName}`,
        order.shipStreet,
        ...(order.shipDetails ? [order.shipDetails] : []),
        `${order.shipPostalCode} ${order.shipCity}, ${order.shipCounty}`,
      ],
      expectedDeliveryDate: order.expectedDeliveryDate
        ? order.expectedDeliveryDate.toISOString().slice(0, 10)
        : null,
      carrier: order.carrier,
      trackingNumber: order.trackingNumber,
      trackingUrl: order.trackingUrl,
    };
    const brand = getBrandName();
    const mail = renderOrderEmail(kind, data, {
      brand,
      withdrawalFormUrl: pageUrl(locale, 'withdrawal'),
      returnsUrl: pageUrl(locale, 'returns'),
      t: translator(locale),
      formatDate: (iso) =>
        new Intl.DateTimeFormat(locale, {
          weekday: 'long',
          day: 'numeric',
          month: 'long',
          timeZone: 'UTC',
        }).format(new Date(`${iso}T12:00:00Z`)),
      colors: COLORS,
    });

    const transport = getEmailTransport();
    let status: 'sent' | 'failed' = 'sent';
    let detail: string | null = null;
    if (!transport) {
      status = 'failed';
      detail = 'No e-mail transport configured';
    } else {
      try {
        await transport.send({
          to: order.email,
          from: getMailFrom(brand),
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
        });
      } catch (err) {
        status = 'failed';
        detail = err instanceof Error ? err.message.slice(0, 300) : 'Unknown error';
      }
    }
    if (status === 'failed') {
      // The recipient is deliberately not logged here; the order event holds the context.
      console.error(`[email] ${kind} for order ${order.number} failed: ${detail}`);
    }
    const eventData: Prisma.InputJsonObject = {
      kind,
      status,
      to: order.email,
      subject: mail.subject,
      locale,
      transport: transport?.kind ?? 'none',
      ...(detail ? { error: detail } : {}),
    };
    await prisma.orderEvent.create({
      data: {
        orderId: order.id,
        type: 'EMAIL',
        message: `${kind}: ${status}`,
        data: eventData,
        actorType: 'system',
      },
    });
    return status;
  } catch (err) {
    console.error(
      `[email] ${kind} for order ${orderId ?? '?'} could not be processed:`,
      err instanceof Error ? err.message : err,
    );
    return 'failed';
  }
}
