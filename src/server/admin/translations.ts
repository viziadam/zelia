import {
  LOCALES,
  TRANSLATION_TYPES,
  missingLocales,
  summarize,
  type Locale,
  type TranslationFields,
  type TranslationItem,
  type TranslationSummary,
  type TranslationType,
  type TranslationTypeKey,
} from '@/domain/translations';
import { prisma } from '@/server/db';
import { listEmailTemplates } from '@/server/admin/content';

type Row = { id: string; label: string; href: string | null; translations: Translated[] };
type Translated = { locale: Locale } & TranslationFields;

function typeOf(key: TranslationTypeKey): TranslationType {
  const t = TRANSLATION_TYPES.find((x) => x.key === key);
  if (!t) throw new Error(`Unknown translation type ${key}`);
  return t;
}

function toItems(type: TranslationType, rows: Row[]): TranslationItem[] {
  return rows.map((r) => {
    const byLocale: Partial<Record<Locale, TranslationFields>> = {};
    for (const t of r.translations) byLocale[t.locale] = t;
    return {
      id: r.id,
      label: r.label,
      href: r.href,
      missing: missingLocales(byLocale, type.required, type.anyOf),
    };
  });
}

const roName = (list: { locale: Locale; name?: string | null }[], fallback: string) =>
  list.find((t) => t.locale === 'ro')?.name?.trim() || fallback;

type Loader = () => Promise<Row[]>;

const LOADERS: Record<TranslationTypeKey, Loader> = {
  async products() {
    const rows = await prisma.product.findMany({
      where: { status: { not: 'ARCHIVED' } },
      orderBy: { sku: 'asc' },
      select: { id: true, sku: true, translations: true },
    });
    return rows.map((p) => ({
      id: p.id,
      label: `${roName(p.translations, p.sku)} (${p.sku})`,
      href: `/admin/products/${p.id}`,
      translations: p.translations,
    }));
  },
  async categories() {
    const rows = await prisma.category.findMany({
      orderBy: [{ position: 'asc' }, { key: 'asc' }],
      select: { id: true, key: true, translations: true },
    });
    return rows.map((c) => ({
      id: c.id,
      label: roName(c.translations, c.key),
      href: `/admin/categories/${c.id}`,
      translations: c.translations,
    }));
  },
  async attributes() {
    const rows = await prisma.attribute.findMany({
      orderBy: { key: 'asc' },
      select: { id: true, key: true, translations: true },
    });
    return rows.map((a) => ({
      id: a.id,
      label: roName(a.translations, a.key),
      href: `/admin/attributes/${a.id}`,
      translations: a.translations,
    }));
  },
  async attributeOptions() {
    const rows = await prisma.attributeOption.findMany({
      orderBy: [{ attributeId: 'asc' }, { position: 'asc' }],
      select: {
        id: true,
        key: true,
        translations: true,
        attribute: { select: { id: true, key: true, translations: true } },
      },
    });
    return rows.map((o) => ({
      id: o.id,
      label: `${roName(o.attribute.translations, o.attribute.key)}: ${roName(o.translations, o.key)}`,
      href: `/admin/attributes/${o.attribute.id}`,
      translations: o.translations,
    }));
  },
  async pages() {
    const rows = await prisma.page.findMany({
      orderBy: { key: 'asc' },
      select: { id: true, key: true, translations: true },
    });
    return rows.map((p) => ({
      id: p.id,
      label: p.key,
      href: `/admin/content/pages/${p.id}`,
      translations: p.translations,
    }));
  },
  async emailTemplates() {
    // The e-mails are catalogue texts (S4.2): a language counts as complete when its subject is not blank.
    return (await listEmailTemplates()).map((e) => ({
      id: e.kind,
      label: e.kind,
      href: `/admin/content/emails/${e.kind}`,
      translations: LOCALES.map((locale) => ({ locale, subject: e.subject[locale] })),
    }));
  },
  async homepageBlocks() {
    const rows = await prisma.homepageBlock.findMany({
      orderBy: { position: 'asc' },
      select: { id: true, type: true, position: true, translations: true },
    });
    return rows.map((b) => ({
      id: b.id,
      label: `${b.position + 1}. ${b.type}`,
      href: `/admin/homepage/${b.id}`,
      translations: b.translations,
    }));
  },
  async banners() {
    const rows = await prisma.banner.findMany({
      orderBy: { position: 'asc' },
      select: { id: true, translations: true },
    });
    return rows.map((b) => ({
      id: b.id,
      label: b.translations.find((t) => t.locale === 'ro')?.title?.trim() || b.id,
      href: `/admin/homepage/banners/${b.id}`,
      translations: b.translations,
    }));
  },
  async announcements() {
    const rows = await prisma.announcementBarMessage.findMany({
      orderBy: { position: 'asc' },
      select: { id: true, translations: true },
    });
    return rows.map((m) => ({
      id: m.id,
      label: m.translations.find((t) => t.locale === 'ro')?.text?.trim() || m.id,
      href: '/admin/homepage',
      translations: m.translations,
    }));
  },
  async topbar() {
    const rows = await prisma.topbarMessage.findMany({
      orderBy: { position: 'asc' },
      select: { id: true, translations: true },
    });
    return rows.map((m) => ({
      id: m.id,
      label: m.translations.find((t) => t.locale === 'ro')?.text?.trim() || m.id,
      href: '/admin/homepage/topbar',
      translations: m.translations,
    }));
  },
  async shipping() {
    const rows = await prisma.shippingMethod.findMany({
      orderBy: { position: 'asc' },
      select: { id: true, code: true, translations: true },
    });
    return rows.map((m) => ({
      id: m.id,
      label: roName(m.translations, m.code),
      href: '/admin/settings/shipping',
      translations: m.translations,
    }));
  },
  async payment() {
    const rows = await prisma.paymentOption.findMany({
      orderBy: { position: 'asc' },
      select: { id: true, method: true, translations: true },
    });
    return rows.map((m) => ({
      id: m.id,
      label: roName(m.translations, m.method),
      href: '/admin/settings/shipping',
      translations: m.translations,
    }));
  },
  async coupons() {
    const rows = await prisma.coupon.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: { id: true, code: true, translations: true },
    });
    return rows.map((c) => ({
      id: c.id,
      label: c.code,
      href: `/admin/coupons/${c.id}`,
      translations: c.translations,
    }));
  },
  async promotions() {
    const rows = await prisma.promotion.findMany({
      orderBy: { createdAt: 'desc' },
      take: 500,
      select: { id: true, translations: true },
    });
    return rows.map((p) => ({
      id: p.id,
      label: roName(p.translations, p.id),
      href: `/admin/promotions/${p.id}`,
      translations: p.translations,
    }));
  },
};

export async function listTranslationItems(key: TranslationTypeKey): Promise<TranslationItem[]> {
  const type = typeOf(key);
  return toItems(type, await LOADERS[key]());
}

export type TranslationOverview = { key: TranslationTypeKey; summary: TranslationSummary };

/** Per-type counts for the overview, plus the items of every type (small catalogues; one pass). */
export async function getTranslationOverview(): Promise<{
  overview: TranslationOverview[];
  items: Record<TranslationTypeKey, TranslationItem[]>;
}> {
  const entries = await Promise.all(
    TRANSLATION_TYPES.map(async (t) => [t.key, await listTranslationItems(t.key)] as const),
  );
  const items = Object.fromEntries(entries) as Record<TranslationTypeKey, TranslationItem[]>;
  return {
    overview: TRANSLATION_TYPES.map((t) => ({ key: t.key, summary: summarize(items[t.key]) })),
    items,
  };
}
