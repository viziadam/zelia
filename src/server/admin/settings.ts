import type { TaxLimits } from '@/domain/dashboard';
import type { Prisma } from '@/generated/prisma/client';
import type {
  CabinData,
  EmailData,
  MiscData,
  PaymentOptionData,
  PricingData,
  ShippingMethodData,
  StoreData,
  StripeData,
  TrackingData,
  VatData,
} from '@/domain/settings-form';
import { parseRemovedProductMode, type IndexingData } from '@/domain/indexing';
import { INDEXNOW_KEY_SETTING } from '@/server/seo/indexnow';
import { clearRemovedProductsCache, REMOVED_PRODUCTS_KEY } from '@/server/seo/removed-products';
import type { PresenceData } from '@/domain/structured-data';
import { compactSeoTemplates, mergeSeoTemplates, type SeoTemplates } from '@/domain/seo-templates';
import { formatBaniInput } from '@/domain/product-form';
import type { ReturnsData } from '@/domain/withdrawal';
import { writeAudit } from '@/server/audit';
import { AIRLINE_PAGES_KEY } from '@/domain/airline-pages';
import { encryptSecret } from '@/server/crypto';
import { AUDIT_ENABLED_KEY, AUDIT_MAX_PAGES_KEY, DEFAULT_MAX_PAGES } from '@/server/seo/audit-run';
import { prisma } from '@/server/db';
import { deleteUploadByUrl, saveImage, sniffImage } from '@/server/files';
import { latestRates, refreshBnrRates, storeRates, type FxResult } from '@/server/fx';
import { SETTING_KEYS as K } from '@/server/store-settings';

/** The SAL pictogram is a small banner (250×50 px); a few hundred KB is plenty. */
const ANPC_IMAGE_MAX_BYTES = 500 * 1024;

type Entry = { key: string; value: unknown; secret?: boolean };

/**
 * Writes settings in one transaction and records what changed. `null`/empty removes the row so the
 * environment fallback applies again. Secret values are encrypted and never appear in the audit log.
 */
async function writeSettings(adminId: string, action: string, entries: Entry[]): Promise<void> {
  const before = await prisma.setting.findMany({
    where: { key: { in: entries.map((e) => e.key) } },
  });
  const old = new Map(before.map((r) => [r.key, r]));
  await prisma.$transaction(
    entries.map((e) => {
      const empty = e.value === null || e.value === '' || e.value === undefined;
      if (empty) return prisma.setting.deleteMany({ where: { key: e.key } });
      const value = e.secret ? encryptSecret(String(e.value)) : (e.value as Prisma.InputJsonValue);
      return prisma.setting.upsert({
        where: { key: e.key },
        create: { key: e.key, value, encrypted: !!e.secret },
        update: { value, encrypted: !!e.secret },
      });
    }),
  );
  const show = (e: Entry) => (e.secret ? '[secret]' : (e.value ?? null));
  await writeAudit({
    adminUserId: adminId,
    action,
    entityType: 'Setting',
    before: Object.fromEntries(
      entries.map((e) => [
        e.key,
        e.secret ? (old.has(e.key) ? '[secret]' : null) : (old.get(e.key)?.value ?? null),
      ]),
    ),
    after: Object.fromEntries(entries.map((e) => [e.key, show(e)])),
  });
}

// ───────────── Reading (for the forms) ─────────────

export type SettingsView = Awaited<ReturnType<typeof getSettingsView>>;

const str = (v: unknown) => (typeof v === 'string' ? v : '');
const num = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) ? String(v).replace('.', ',') : '';

/** Everything the settings forms show. Secrets appear only as "is set" flags, never as values. */
export async function getSettingsView() {
  const rows = await prisma.setting.findMany();
  const all = new Map(rows.map((r) => [r.key, r]));
  const plain = (key: string): unknown => {
    const r = all.get(key);
    return r && !r.encrypted ? r.value : undefined;
  };
  const isSet = (key: string) => all.get(key)?.encrypted === true;

  const [methods, options, cabins, bnr, manual] = await Promise.all([
    prisma.shippingMethod.findMany({
      orderBy: { position: 'asc' },
      include: { translations: true },
    }),
    prisma.paymentOption.findMany({
      orderBy: { position: 'asc' },
      include: { translations: true },
    }),
    prisma.airlineCabinSize.findMany({ orderBy: [{ position: 'asc' }, { airline: 'asc' }] }),
    latestRates('bnr'),
    latestRates('manual'),
  ]);
  const tr = <T extends { locale: string; name: string; description?: string | null }>(
    list: T[],
    locale: string,
  ) => list.find((t) => t.locale === locale);

  return {
    store: {
      brandName: str(plain(K.brandName)),
      siteUrl: str(plain(K.siteUrl)),
      contactEmail: str(plain(K.contactEmail)),
      contactPhone: str(plain(K.contactPhone)),
      sellerName: str(plain(K.sellerName)),
      sellerAddress: str(plain(K.sellerAddress)),
      sellerTaxId: str(plain(K.sellerTaxId)),
      sellerVatId: str(plain(K.sellerVatId)),
      sellerExId: str(plain(K.sellerExId)),
      sellerEprNumber: str(plain(K.sellerEprNumber)),
    },
    seo: { templates: mergeSeoTemplates(plain(K.seoTemplates)) },
    indexing: {
      removedProducts: parseRemovedProductMode(plain(REMOVED_PRODUCTS_KEY)),
      indexNowKey: str(plain(INDEXNOW_KEY_SETTING)),
    },
    presence: {
      logoUrl: str(plain(K.logoUrl)),
      socialLinks: Array.isArray(plain(K.sameAs)) ? (plain(K.sameAs) as string[]).join('\n') : '',
    },
    returns: {
      address: str(plain(K.returnsAddress)),
      instructionsRo: str(plain(K.returnsInstructions('ro'))),
      instructionsHu: str(plain(K.returnsInstructions('hu'))),
      instructionsEn: str(plain(K.returnsInstructions('en'))),
      costBearer: plain(K.returnsCostBearer) === 'SELLER' ? 'SELLER' : 'CUSTOMER',
      anpcLink: str(plain(K.anpcLink)),
      anpcImageUrl: str(plain(K.anpcImage)),
    },
    tracking: {
      ga4Id: str(plain(K.trackingGa4)),
      metaPixelId: str(plain(K.trackingMeta)),
    },
    vat: {
      mode: str(plain(K.vatMode)) || 'HU_SUBJECT_EXEMPT',
      ratePercent:
        typeof plain(K.vatRateBps) === 'number'
          ? String((plain(K.vatRateBps) as number) / 100).replace('.', ',')
          : '21',
      noteRo: str(plain(K.vatNote('ro'))),
      noteHu: str(plain(K.vatNote('hu'))),
      noteEn: str(plain(K.vatNote('en'))),
    },
    pricing: {
      marginPercent: num(plain(K.marginPercent)) || '45',
      minMarginPercent: num(plain(K.minMarginPercent)) || '20',
      rounding: str(plain(K.rounding)) || '99',
      costBasis: plain(K.costBasis) === 'net' ? 'net' : 'gross',
      fxSource: plain(K.fxSource) === 'MANUAL' ? 'MANUAL' : 'BNR',
      manualHufRon: num(plain(K.fxManualHufRon)),
      manualEurRon: num(plain(K.fxManualEurRon)),
    },
    rates: { bnr, manual },
    shipping: methods.map((m) => ({
      id: m.id,
      code: m.code,
      input: {
        nameRo: tr(m.translations, 'ro')?.name ?? '',
        nameHu: tr(m.translations, 'hu')?.name ?? '',
        nameEn: tr(m.translations, 'en')?.name ?? '',
        descriptionRo: tr(m.translations, 'ro')?.description ?? '',
        descriptionHu: tr(m.translations, 'hu')?.description ?? '',
        descriptionEn: tr(m.translations, 'en')?.description ?? '',
        price: formatBaniInput(m.priceBani),
        freeOver: m.freeOverBani === null ? '' : formatBaniInput(m.freeOverBani),
        codFee: formatBaniInput(m.codFeeBani),
        minDays: String(m.minDays),
        maxDays: String(m.maxDays),
        cutoffTime: m.cutoffTime,
        handlingDays: String(m.handlingDays),
        enabled: m.enabled,
      },
    })),
    payments: options.map((o) => ({
      id: o.id,
      method: o.method,
      input: {
        nameRo: tr(o.translations, 'ro')?.name ?? '',
        nameHu: tr(o.translations, 'hu')?.name ?? '',
        nameEn: tr(o.translations, 'en')?.name ?? '',
        fee: formatBaniInput(o.feeBani),
        enabled: o.enabled,
      },
    })),
    stripe: {
      secretKeySet: isSet(K.stripeSecretKey),
      webhookSecretSet: isSet(K.stripeWebhookSecret),
    },
    email: {
      host: str(plain(K.mailHost)),
      port: typeof plain(K.mailPort) === 'number' ? String(plain(K.mailPort)) : '',
      user: str(plain(K.mailUser)),
      from: str(plain(K.mailFrom)),
      bcc: str(plain(K.mailBcc)),
      passwordSet: isSet(K.mailPassword),
    },
    cabins: cabins.map((c) => ({
      id: c.id,
      input: {
        airline: c.airline,
        bagType: c.bagType,
        heightCm: String(c.maxHeightCm).replace('.', ','),
        widthCm: String(c.maxWidthCm).replace('.', ','),
        depthCm: String(c.maxDepthCm).replace('.', ','),
        weightKg: c.maxWeightKg === null ? '' : String(c.maxWeightKg).replace('.', ','),
        enabled: c.enabled,
      },
    })),
    misc: {
      holidays: Array.isArray(plain(K.holidays)) ? (plain(K.holidays) as string[]).join('\n') : '',
      limitedThreshold:
        typeof plain(K.limitedThreshold) === 'number' ? String(plain(K.limitedThreshold)) : '3',
      glsTrackingUrl:
        typeof plain(K.glsTrackingUrl) === 'string' ? (plain(K.glsTrackingUrl) as string) : '',
    },
  };
}

// ───────────── Writing ─────────────

export async function saveStore(adminId: string, d: StoreData): Promise<void> {
  await writeSettings(adminId, 'settings.store', [
    { key: K.brandName, value: d.brandName },
    { key: K.siteUrl, value: d.siteUrl },
    { key: K.contactEmail, value: d.contactEmail },
    { key: K.contactPhone, value: d.contactPhone },
    { key: K.sellerName, value: d.sellerName },
    { key: K.sellerAddress, value: d.sellerAddress },
    { key: K.sellerTaxId, value: d.sellerTaxId },
    { key: K.sellerVatId, value: d.sellerVatId },
    { key: K.sellerExId, value: d.sellerExId },
    { key: K.sellerEprNumber, value: d.sellerEprNumber },
  ]);
}

/** Stores only the templates that differ from the defaults (an all-default set removes the row). */
export async function saveSeoTemplates(adminId: string, data: SeoTemplates): Promise<void> {
  const compact = compactSeoTemplates(data);
  await writeSettings(adminId, 'settings.seo', [
    { key: K.seoTemplates, value: Object.keys(compact).length ? compact : null },
  ]);
}

/** Logo and social profile links (S5.2); blanks remove the rows. */
/** What archived products answer (301/410) and the IndexNow key; the default mode removes the row. */
export async function saveIndexing(adminId: string, d: IndexingData): Promise<void> {
  await writeSettings(adminId, 'settings.indexing', [
    { key: REMOVED_PRODUCTS_KEY, value: d.removedProducts === 'gone' ? 'gone' : null },
    { key: INDEXNOW_KEY_SETTING, value: d.indexNowKey },
  ]);
  clearRemovedProductsCache();
}

/** Switches the airline cabin-baggage pages on or off (off removes the row, so the default stays off). */
export async function saveAirlinePages(adminId: string, enabled: boolean): Promise<void> {
  await writeSettings(adminId, 'settings.airlinePages', [
    { key: AIRLINE_PAGES_KEY, value: enabled ? true : null },
  ]);
}

/** The nightly SEO audit switch (on = default, stored as off) and its page limit (default removes the row). */
export async function saveAuditSettings(
  adminId: string,
  d: { enabled: boolean; maxPages: number },
): Promise<void> {
  await writeSettings(adminId, 'settings.seoAudit', [
    { key: AUDIT_ENABLED_KEY, value: d.enabled ? null : false },
    { key: AUDIT_MAX_PAGES_KEY, value: d.maxPages === DEFAULT_MAX_PAGES ? null : d.maxPages },
  ]);
}

export async function savePresence(adminId: string, d: PresenceData): Promise<void> {
  await writeSettings(adminId, 'settings.presence', [
    { key: K.logoUrl, value: d.logoUrl },
    { key: K.sameAs, value: d.sameAs.length ? d.sameAs : null },
  ]);
}

export async function saveReturns(adminId: string, d: ReturnsData): Promise<void> {
  await writeSettings(adminId, 'settings.returns', [
    { key: K.returnsAddress, value: d.address },
    { key: K.returnsInstructions('ro'), value: d.instructionsRo },
    { key: K.returnsInstructions('hu'), value: d.instructionsHu },
    { key: K.returnsInstructions('en'), value: d.instructionsEn },
    { key: K.returnsCostBearer, value: d.costBearer },
    { key: K.anpcLink, value: d.anpcLink },
  ]);
}

/** Replaces (or, with `bytes` null, removes) the ANPC SAL pictogram image shown in the footer. */
export async function saveAnpcImage(
  adminId: string,
  bytes: Uint8Array | null,
): Promise<{ ok: true } | { ok: false; code: 'too_large' | 'not_image' }> {
  const old = await prisma.setting.findUnique({ where: { key: K.anpcImage } });
  let url = '';
  if (bytes) {
    if (bytes.length > ANPC_IMAGE_MAX_BYTES) return { ok: false, code: 'too_large' };
    const kind = sniffImage(bytes);
    if (!kind) return { ok: false, code: 'not_image' };
    url = await saveImage('site', bytes, kind);
  }
  await writeSettings(adminId, 'settings.anpc_image', [{ key: K.anpcImage, value: url }]);
  if (typeof old?.value === 'string' && old.value) await deleteUploadByUrl(old.value);
  return { ok: true };
}

/** Orders keep the mode and rate they were placed with (snapshot), so this only affects new orders. */
export async function saveVat(adminId: string, d: VatData): Promise<void> {
  await writeSettings(adminId, 'settings.vat', [
    { key: K.vatMode, value: d.mode },
    { key: K.vatRateBps, value: d.rateBps },
    { key: K.vatNote('ro'), value: d.notes.ro },
    { key: K.vatNote('hu'), value: d.notes.hu },
    { key: K.vatNote('en'), value: d.notes.en },
  ]);
}

/** The tax-threshold limits of the dashboard monitor (whole currency units). */
export async function saveTaxLimits(adminId: string, d: TaxLimits): Promise<void> {
  await writeSettings(adminId, 'settings.tax_limits', [
    { key: K.taxEuDistanceEur, value: d.euDistanceEur },
    { key: K.taxRoSmeRon, value: d.roSmeRon },
    { key: K.taxEuSmeEur, value: d.euSmeEur },
    { key: K.taxHufFlat, value: d.hufFlat },
  ]);
}

export async function savePricing(adminId: string, d: PricingData): Promise<void> {
  await writeSettings(adminId, 'settings.pricing', [
    { key: K.marginPercent, value: d.marginPercent },
    { key: K.minMarginPercent, value: d.minMarginPercent },
    { key: K.rounding, value: d.rounding },
    { key: K.costBasis, value: d.costBasis },
    { key: K.fxSource, value: d.fxSource },
    { key: K.fxManualHufRon, value: d.fxSource === 'MANUAL' ? d.manualHufRon : null },
    { key: K.fxManualEurRon, value: d.fxSource === 'MANUAL' ? d.manualEurRon : null },
  ]);
  if (d.fxSource === 'MANUAL' && d.manualHufRon && d.manualEurRon) {
    // kept as history next to the BNR rates; the EUR/HUF cross rate follows from the two
    await storeRates(
      new Date().toISOString().slice(0, 10),
      { hufRon: d.manualHufRon, eurRon: d.manualEurRon, eurHuf: d.manualEurRon / d.manualHufRon },
      'manual',
    );
  }
}

export async function refreshRates(
  adminId: string,
  fetchImpl?: Parameters<typeof refreshBnrRates>[0],
): Promise<FxResult> {
  const r = await refreshBnrRates(fetchImpl);
  await writeAudit({
    adminUserId: adminId,
    action: 'settings.fx_refresh',
    entityType: 'ExchangeRate',
    after: r.ok
      ? { date: r.rates.date, eurRon: r.rates.eurRon, hufRon: r.rates.hufRon }
      : { error: r.reason },
  });
  return r;
}

export type ItemResult = { ok: true } | { ok: false; code: 'not_found' | 'last_enabled' };

export async function saveShippingMethod(
  adminId: string,
  id: string,
  d: ShippingMethodData,
): Promise<ItemResult> {
  const existing = await prisma.shippingMethod.findUnique({ where: { id } });
  if (!existing) return { ok: false, code: 'not_found' };
  // Switching off the only delivery method would leave the checkout without any way to ship.
  if (!d.enabled && existing.enabled) {
    const others = await prisma.shippingMethod.count({ where: { enabled: true, id: { not: id } } });
    if (others === 0) return { ok: false, code: 'last_enabled' };
  }
  await prisma.$transaction(async (tx) => {
    await tx.shippingMethod.update({
      where: { id },
      data: {
        priceBani: d.priceBani,
        freeOverBani: d.freeOverBani,
        codFeeBani: d.codFeeBani,
        minDays: d.minDays,
        maxDays: d.maxDays,
        cutoffTime: d.cutoffTime,
        handlingDays: d.handlingDays,
        enabled: d.enabled,
      },
    });
    for (const locale of ['ro', 'hu', 'en'] as const) {
      const name = d.names[locale];
      if (!name) {
        await tx.shippingMethodTranslation.deleteMany({ where: { methodId: id, locale } });
        continue;
      }
      const description = d.descriptions[locale] || null;
      await tx.shippingMethodTranslation.upsert({
        where: { methodId_locale: { methodId: id, locale } },
        create: { methodId: id, locale, name, description },
        update: { name, description },
      });
    }
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'settings.shipping',
    entityType: 'ShippingMethod',
    entityId: id,
    before: {
      priceBani: existing.priceBani,
      freeOverBani: existing.freeOverBani,
      codFeeBani: existing.codFeeBani,
      enabled: existing.enabled,
    },
    after: {
      priceBani: d.priceBani,
      freeOverBani: d.freeOverBani,
      codFeeBani: d.codFeeBani,
      enabled: d.enabled,
    },
  });
  return { ok: true };
}

export async function savePaymentOption(
  adminId: string,
  id: string,
  d: PaymentOptionData,
): Promise<ItemResult> {
  const existing = await prisma.paymentOption.findUnique({ where: { id } });
  if (!existing) return { ok: false, code: 'not_found' };
  if (!d.enabled && existing.enabled) {
    const others = await prisma.paymentOption.count({ where: { enabled: true, id: { not: id } } });
    if (others === 0) return { ok: false, code: 'last_enabled' };
  }
  await prisma.$transaction(async (tx) => {
    await tx.paymentOption.update({
      where: { id },
      data: { feeBani: d.feeBani, enabled: d.enabled },
    });
    for (const locale of ['ro', 'hu', 'en'] as const) {
      const name = d.names[locale];
      if (!name) {
        await tx.paymentOptionTranslation.deleteMany({ where: { optionId: id, locale } });
        continue;
      }
      await tx.paymentOptionTranslation.upsert({
        where: { optionId_locale: { optionId: id, locale } },
        create: { optionId: id, locale, name },
        update: { name },
      });
    }
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'settings.payment_option',
    entityType: 'PaymentOption',
    entityId: id,
    before: { feeBani: existing.feeBani, enabled: existing.enabled },
    after: { feeBani: d.feeBani, enabled: d.enabled },
  });
  return { ok: true };
}

export async function saveEmail(adminId: string, d: EmailData): Promise<void> {
  const entries: Entry[] = [
    { key: K.mailHost, value: d.host },
    { key: K.mailPort, value: d.port },
    { key: K.mailUser, value: d.user },
    { key: K.mailFrom, value: d.from },
    { key: K.mailBcc, value: d.bcc },
  ];
  // an empty password field keeps the stored one
  if (d.password !== null) entries.push({ key: K.mailPassword, value: d.password, secret: true });
  await writeSettings(adminId, 'settings.email', entries);
}

export async function saveStripe(adminId: string, d: StripeData): Promise<void> {
  const entries: Entry[] = [];
  if (d.secretKey) entries.push({ key: K.stripeSecretKey, value: d.secretKey, secret: true });
  if (d.webhookSecret)
    entries.push({ key: K.stripeWebhookSecret, value: d.webhookSecret, secret: true });
  if (entries.length) await writeSettings(adminId, 'settings.stripe', entries);
}

const SECRET_KEYS = [K.mailPassword, K.stripeSecretKey, K.stripeWebhookSecret] as const;

/** Removes a stored secret (the environment value, if any, applies again). */
export async function clearSecret(adminId: string, key: string): Promise<boolean> {
  if (!(SECRET_KEYS as readonly string[]).includes(key)) return false;
  await writeSettings(adminId, 'settings.secret_cleared', [{ key, value: null, secret: true }]);
  return true;
}

export async function saveMisc(adminId: string, d: MiscData): Promise<void> {
  await writeSettings(adminId, 'settings.misc', [
    { key: K.holidays, value: d.holidays.length ? d.holidays : null },
    { key: K.limitedThreshold, value: d.limitedThreshold },
    { key: K.glsTrackingUrl, value: d.glsTrackingUrl },
  ]);
}

export async function saveTracking(adminId: string, d: TrackingData): Promise<void> {
  await writeSettings(adminId, 'settings.tracking', [
    { key: K.trackingGa4, value: d.ga4Id },
    { key: K.trackingMeta, value: d.metaPixelId },
  ]);
}

export async function saveCabin(
  adminId: string,
  id: string | null,
  d: CabinData,
): Promise<ItemResult & { id?: string }> {
  const data = {
    airline: d.airline,
    bagType: d.bagType,
    maxHeightCm: d.heightCm,
    maxWidthCm: d.widthCm,
    maxDepthCm: d.depthCm,
    maxWeightKg: d.weightKg,
    enabled: d.enabled,
  };
  let saved: { id: string };
  if (id) {
    if (!(await prisma.airlineCabinSize.findUnique({ where: { id } })))
      return { ok: false, code: 'not_found' };
    saved = await prisma.airlineCabinSize.update({ where: { id }, data });
  } else {
    const max = await prisma.airlineCabinSize.aggregate({ _max: { position: true } });
    saved = await prisma.airlineCabinSize.create({
      data: { ...data, position: (max._max.position ?? -1) + 1 },
    });
  }
  await writeAudit({
    adminUserId: adminId,
    action: id ? 'settings.cabin_update' : 'settings.cabin_create',
    entityType: 'AirlineCabinSize',
    entityId: saved.id,
    after: data,
  });
  return { ok: true, id: saved.id };
}

export async function deleteCabin(adminId: string, id: string): Promise<ItemResult> {
  const existing = await prisma.airlineCabinSize.findUnique({ where: { id } });
  if (!existing) return { ok: false, code: 'not_found' };
  await prisma.airlineCabinSize.delete({ where: { id } });
  await writeAudit({
    adminUserId: adminId,
    action: 'settings.cabin_delete',
    entityType: 'AirlineCabinSize',
    entityId: id,
    before: { airline: existing.airline, bagType: existing.bagType },
  });
  return { ok: true };
}
