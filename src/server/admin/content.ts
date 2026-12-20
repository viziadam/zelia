import {
  EMAIL_TEMPLATE_KINDS,
  emailTemplateKeys,
  flattenMessages,
  isEditableMessage,
  placeholdersOf,
  validateMessageValue,
  validatePageInput,
  type EmailTemplateKind,
  type MessageApp,
  type PageInput,
} from '@/domain/content';
import { LOCALES, type AppLocale } from '@/i18n/routing';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { clearMessageCache, loadOverrides } from '@/server/messages';
import enEmail from '../../../messages/email/en.json';
import huEmail from '../../../messages/email/hu.json';
import roEmail from '../../../messages/email/ro.json';
import enShop from '../../../messages/shop/en.json';
import huShop from '../../../messages/shop/hu.json';
import roShop from '../../../messages/shop/ro.json';

type ByLocale<T> = Record<AppLocale, T>;

const CATALOGUES: Record<MessageApp, ByLocale<Record<string, string>>> = {
  shop: {
    ro: flattenMessages(roShop),
    hu: flattenMessages(huShop),
    en: flattenMessages(enShop),
  },
  email: {
    ro: flattenMessages(roEmail),
    hu: flattenMessages(huEmail),
    en: flattenMessages(enEmail),
  },
};

/** Every key of a catalogue (identical in the three languages: a unit test guards that). */
export const catalogueKeys = (app: MessageApp): string[] => Object.keys(CATALOGUES[app].ro);

// ───────────── Static pages ─────────────

export type AdminPageRow = {
  id: string;
  key: string;
  published: boolean;
  updatedAt: Date;
  locales: ByLocale<{ title: string; slug: string } | null>;
};

export async function listPages(): Promise<AdminPageRow[]> {
  const rows = await prisma.page.findMany({
    orderBy: { key: 'asc' },
    include: { translations: true },
  });
  return rows.map((p) => ({
    id: p.id,
    key: p.key,
    published: p.published,
    updatedAt: p.updatedAt,
    locales: Object.fromEntries(
      LOCALES.map((l) => {
        const t = p.translations.find((x) => x.locale === l);
        return [l, t ? { title: t.title, slug: t.slug } : null];
      }),
    ) as AdminPageRow['locales'],
  }));
}

export type PageEdit = {
  id: string;
  key: string;
  published: boolean;
  locales: ByLocale<{
    title: string;
    slug: string;
    body: string;
    seoTitle: string;
    seoDescription: string;
  }>;
};

export async function getPageForEdit(id: string): Promise<PageEdit | null> {
  const p = await prisma.page.findUnique({ where: { id }, include: { translations: true } });
  if (!p) return null;
  return {
    id: p.id,
    key: p.key,
    published: p.published,
    locales: Object.fromEntries(
      LOCALES.map((l) => {
        const t = p.translations.find((x) => x.locale === l);
        return [
          l,
          {
            title: t?.title ?? '',
            slug: t?.slug ?? '',
            body: t?.body ?? '',
            seoTitle: t?.seoTitle ?? '',
            seoDescription: t?.seoDescription ?? '',
          },
        ];
      }),
    ) as PageEdit['locales'],
  };
}

export type SaveResult = { ok: true } | { ok: false; errors: Record<string, string> };

/**
 * Saves the three language versions of a page (title, body, SEO) and the published flag. All-or-nothing:
 * any invalid field rejects the whole save. The slug is not editable: other pages and e-mails link to it.
 */
export async function savePage(
  adminId: string,
  id: string,
  published: boolean,
  input: ByLocale<PageInput>,
): Promise<SaveResult> {
  const page = await prisma.page.findUnique({ where: { id }, include: { translations: true } });
  if (!page) return { ok: false, errors: { _: 'notFound' } };
  const errors: Record<string, string> = {};
  const values = {} as Record<AppLocale, ReturnType<typeof validatePageInput> & { ok: true }>;
  for (const l of LOCALES) {
    const r = validatePageInput(input[l]);
    if (r.ok) values[l] = r;
    else for (const [f, code] of Object.entries(r.errors)) errors[`${l}.${f}`] = code;
  }
  if (Object.keys(errors).length) return { ok: false, errors };

  await prisma.$transaction(async (tx) => {
    await tx.page.update({ where: { id }, data: { published } });
    for (const l of LOCALES) {
      const existing = page.translations.find((t) => t.locale === l);
      if (!existing) continue; // a language without a row has no slug: the seed creates all three
      await tx.pageTranslation.update({ where: { id: existing.id }, data: values[l].value });
    }
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'content.page.save',
    entityType: 'Page',
    entityId: id,
    before: {
      published: page.published,
      titles: Object.fromEntries(page.translations.map((t) => [t.locale, t.title])),
    },
    after: {
      published,
      titles: Object.fromEntries(LOCALES.map((l) => [l, values[l].value.title])),
    },
  });
  return { ok: true };
}

// ───────────── Catalogue texts (shop and e-mail) ─────────────

export type MessageRow = {
  key: string;
  variables: string[];
  base: ByLocale<string>;
  value: ByLocale<string>;
  overridden: ByLocale<boolean>;
};

async function overridesByLocale(app: MessageApp): Promise<ByLocale<Record<string, string>>> {
  const [ro, hu, en] = await Promise.all(LOCALES.map((l) => loadOverrides(app, l)));
  return { ro: ro!, hu: hu!, en: en! };
}

function toRow(app: MessageApp, key: string, ov: ByLocale<Record<string, string>>): MessageRow {
  const cat = CATALOGUES[app];
  const pick = <T>(f: (l: AppLocale) => T) =>
    Object.fromEntries(LOCALES.map((l) => [l, f(l)])) as ByLocale<T>;
  return {
    key,
    variables: placeholdersOf(cat.ro[key] ?? ''),
    base: pick((l) => cat[l][key] ?? ''),
    value: pick((l) => ov[l][key] ?? cat[l][key] ?? ''),
    overridden: pick((l) => ov[l][key] !== undefined),
  };
}

/** Editable rows of a catalogue, optionally narrowed to some keys. */
export async function getMessageRows(
  app: MessageApp,
  keys?: readonly string[],
): Promise<MessageRow[]> {
  const ov = await overridesByLocale(app);
  return (keys ?? catalogueKeys(app))
    .filter((k) => k in CATALOGUES[app].ro && isEditableMessage(CATALOGUES[app].ro[k]!))
    .map((k) => toRow(app, k, ov));
}

export const SHOP_TEXT_LIMIT = 80;

export type ShopTextsView = {
  namespaces: { name: string; count: number; overridden: number }[];
  rows: MessageRow[];
  total: number;
};

/** The storefront texts of one namespace (or matching a search), at most `SHOP_TEXT_LIMIT` rows. */
export async function getShopTexts(filter: { ns?: string; q?: string }): Promise<ShopTextsView> {
  const ov = await overridesByLocale('shop');
  const editable = catalogueKeys('shop').filter((k) => isEditableMessage(CATALOGUES.shop.ro[k]!));
  const overriddenKeys = new Set(LOCALES.flatMap((l) => Object.keys(ov[l])));
  const byNs = new Map<string, { count: number; overridden: number }>();
  for (const k of editable) {
    const ns = k.split('.')[0]!;
    const e = byNs.get(ns) ?? { count: 0, overridden: 0 };
    e.count += 1;
    if (overriddenKeys.has(k)) e.overridden += 1;
    byNs.set(ns, e);
  }
  const q = filter.q?.trim().toLowerCase();
  const matches = editable.filter((k) => {
    if (filter.ns && k.split('.')[0] !== filter.ns) return false;
    if (!q) return true;
    return (
      k.toLowerCase().includes(q) ||
      LOCALES.some((l) => (ov[l][k] ?? CATALOGUES.shop[l][k] ?? '').toLowerCase().includes(q))
    );
  });
  return {
    namespaces: [...byNs.entries()].map(([name, v]) => ({ name, ...v })),
    rows: matches.slice(0, SHOP_TEXT_LIMIT).map((k) => toRow('shop', k, ov)),
    total: matches.length,
  };
}

export type EmailTemplateSummary = {
  kind: EmailTemplateKind;
  subject: ByLocale<string>;
  overridden: number;
};

export async function listEmailTemplates(): Promise<EmailTemplateSummary[]> {
  const ov = await overridesByLocale('email');
  const all = catalogueKeys('email');
  return EMAIL_TEMPLATE_KINDS.map((kind) => {
    const keys = new Set(emailTemplateKeys(kind, all));
    const subjectKey = `subject.${kind}`;
    return {
      kind,
      subject: Object.fromEntries(
        LOCALES.map((l) => [l, ov[l][subjectKey] ?? CATALOGUES.email[l][subjectKey] ?? '']),
      ) as ByLocale<string>,
      overridden: LOCALES.reduce(
        (n, l) => n + Object.keys(ov[l]).filter((k) => keys.has(k)).length,
        0,
      ),
    };
  });
}

export async function getEmailTemplateRows(kind: EmailTemplateKind): Promise<MessageRow[]> {
  return getMessageRows('email', emailTemplateKeys(kind, catalogueKeys('email')));
}

export type SaveMessagesResult =
  { ok: true; changed: number } | { ok: false; errors: Record<string, string> };

/**
 * Saves edited catalogue texts. `entries` are the values shown in the form: a value equal to the
 * default removes the override, a different one is validated and stored. All-or-nothing.
 */
export async function saveMessages(
  adminId: string,
  app: MessageApp,
  entries: { locale: AppLocale; key: string; value: string }[],
): Promise<SaveMessagesResult> {
  const cat = CATALOGUES[app];
  const current = await overridesByLocale(app);
  const errors: Record<string, string> = {};
  const upserts: { locale: AppLocale; key: string; value: string }[] = [];
  const removals: { locale: AppLocale; key: string }[] = [];
  for (const { locale, key, value } of entries) {
    const base = cat[locale][key];
    const field = `m:${locale}:${key}`;
    if (base === undefined) {
      errors[field] = 'unknown';
      continue;
    }
    const had = current[locale][key];
    if (value === base) {
      if (had !== undefined) removals.push({ locale, key });
      continue;
    }
    if (value === had) continue;
    const check = validateMessageValue(base, value);
    if (check !== 'ok') errors[field] = check;
    else upserts.push({ locale, key, value });
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  if (upserts.length === 0 && removals.length === 0) return { ok: true, changed: 0 };

  await prisma.$transaction([
    ...removals.map((r) =>
      prisma.messageOverride.deleteMany({ where: { app, locale: r.locale, key: r.key } }),
    ),
    ...upserts.map((u) =>
      prisma.messageOverride.upsert({
        where: { app_locale_key: { app, locale: u.locale, key: u.key } },
        create: { app, locale: u.locale, key: u.key, value: u.value },
        update: { value: u.value },
      }),
    ),
  ]);
  clearMessageCache();
  const changedKeys = [...upserts, ...removals].map((c) => `${c.locale}:${c.key}`);
  await writeAudit({
    adminUserId: adminId,
    action: 'content.messages.save',
    entityType: 'MessageOverride',
    entityId: app,
    after: {
      saved: upserts.length,
      reset: removals.length,
      keys: changedKeys.slice(0, 50),
    },
  });
  return { ok: true, changed: upserts.length + removals.length };
}
