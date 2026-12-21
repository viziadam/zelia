'use server';

import { validateTaxLimits } from '@/domain/dashboard';
import { LOCALES } from '@/i18n/routing';
import { SEO_PAGE_TYPES, validateSeoTemplates } from '@/domain/seo-templates';
import { parseIndexingForm } from '@/domain/indexing';
import { parsePresenceForm } from '@/domain/structured-data';
import { validateReturnsForm } from '@/domain/withdrawal';
import {
  validateCabinForm,
  validateEmailForm,
  validateMiscForm,
  validatePaymentOptionForm,
  validatePricingForm,
  validateShippingMethodForm,
  validateStoreForm,
  validateStripeForm,
  validateTrackingForm,
  validateVatForm,
  type Validated,
} from '@/domain/settings-form';
import {
  clearSecret,
  deleteCabin,
  refreshRates,
  saveCabin,
  saveEmail,
  saveAnpcImage,
  saveMisc,
  saveIndexing,
  savePresence,
  saveReturns,
  saveSeoTemplates,
  savePaymentOption,
  savePricing,
  saveShippingMethod,
  saveStore,
  saveStripe,
  saveTaxLimits,
  saveTracking,
  saveVat,
} from '@/server/admin/settings';
import { revalidatePath } from 'next/cache';
import { requireAdmin } from '@/server/admin-guard';

export type SettingsState =
  { ok: true; message?: string } | { ok: false; errors: Record<string, string>; code?: string };

const area = { area: 'settings' } as const;

/** Reads the named text fields (missing → "") and checkboxes (present → true) of a form. */
const read = <K extends string>(fd: FormData, keys: readonly K[]): Record<K, string> =>
  Object.fromEntries(
    keys.map((k) => {
      const v = fd.get(k);
      return [k, typeof v === 'string' ? v : ''];
    }),
  ) as Record<K, string>;
const flag = (fd: FormData, key: string) => fd.get(key) === 'on';

async function run<I, D>(
  v: Validated<I, D>,
  save: (data: D) => Promise<unknown>,
): Promise<SettingsState> {
  if (!v.data) return { ok: false, errors: v.errors as Record<string, string> };
  await save(v.data);
  return { ok: true };
}

export async function saveStoreAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = read(fd, [
    'brandName',
    'siteUrl',
    'contactEmail',
    'contactPhone',
    'sellerName',
    'sellerAddress',
    'sellerTaxId',
    'sellerVatId',
    'sellerExId',
    'sellerEprNumber',
  ] as const);
  return run(validateStoreForm(input), (d) => saveStore(admin.id, d));
}

export async function saveVatAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = read(fd, ['mode', 'ratePercent', 'noteRo', 'noteHu', 'noteEn'] as const);
  return run(validateVatForm(input), (d) => saveVat(admin.id, d));
}

export async function saveTaxLimitsAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const v = validateTaxLimits(
    read(fd, ['euDistanceEur', 'roSmeRon', 'euSmeEur', 'hufFlat'] as const),
  );
  if (!v.ok) return { ok: false, errors: v.errors };
  await saveTaxLimits(admin.id, v.data);
  revalidatePath('/admin');
  return { ok: true };
}

export async function savePricingAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = read(fd, [
    'marginPercent',
    'minMarginPercent',
    'rounding',
    'costBasis',
    'fxSource',
    'manualHufRon',
    'manualEurRon',
  ] as const);
  return run(validatePricingForm(input), (d) => savePricing(admin.id, d));
}

export async function refreshRatesAction(): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const r = await refreshRates(admin.id);
  return r.ok ? { ok: true, message: r.rates.date } : { ok: false, errors: {}, code: r.reason };
}

export async function saveShippingAction(id: string, fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = {
    ...read(fd, [
      'nameRo',
      'nameHu',
      'nameEn',
      'descriptionRo',
      'descriptionHu',
      'descriptionEn',
      'price',
      'freeOver',
      'codFee',
      'minDays',
      'maxDays',
      'cutoffTime',
      'handlingDays',
    ] as const),
    enabled: flag(fd, 'enabled'),
  };
  const v = validateShippingMethodForm(input);
  if (!v.data) return { ok: false, errors: v.errors as Record<string, string> };
  const r = await saveShippingMethod(admin.id, id, v.data);
  return r.ok ? { ok: true } : { ok: false, errors: {}, code: r.code };
}

export async function savePaymentAction(id: string, fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = {
    ...read(fd, ['nameRo', 'nameHu', 'nameEn', 'fee'] as const),
    enabled: flag(fd, 'enabled'),
  };
  const v = validatePaymentOptionForm(input);
  if (!v.data) return { ok: false, errors: v.errors as Record<string, string> };
  const r = await savePaymentOption(admin.id, id, v.data);
  return r.ok ? { ok: true } : { ok: false, errors: {}, code: r.code };
}

export async function saveEmailAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = read(fd, ['host', 'port', 'user', 'password', 'from', 'bcc'] as const);
  return run(validateEmailForm(input), (d) => saveEmail(admin.id, d));
}

export async function saveStripeAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = read(fd, ['secretKey', 'webhookSecret'] as const);
  return run(validateStripeForm(input), (d) => saveStripe(admin.id, d));
}

export async function clearSecretAction(key: string): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  return (await clearSecret(admin.id, key))
    ? { ok: true }
    : { ok: false, errors: {}, code: 'invalid' };
}

export async function saveMiscAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = read(fd, ['holidays', 'limitedThreshold', 'glsTrackingUrl'] as const);
  return run(validateMiscForm(input), (d) => saveMisc(admin.id, d));
}

export async function saveTrackingAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = read(fd, ['ga4Id', 'metaPixelId'] as const);
  return run(validateTrackingForm(input), (d) => saveTracking(admin.id, d));
}

export async function saveCabinAction(id: string | null, fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = {
    ...read(fd, ['airline', 'bagType', 'heightCm', 'widthCm', 'depthCm', 'weightKg'] as const),
    enabled: flag(fd, 'enabled'),
  };
  const v = validateCabinForm(input);
  if (!v.data) return { ok: false, errors: v.errors as Record<string, string> };
  const r = await saveCabin(admin.id, id, v.data);
  return r.ok ? { ok: true } : { ok: false, errors: {}, code: r.code };
}

export async function deleteCabinAction(id: string): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const r = await deleteCabin(admin.id, id);
  return r.ok ? { ok: true } : { ok: false, errors: {}, code: r.code };
}

/** Return address, instructions, who pays the return, and the ANPC SAL pictogram (link and image). */
export async function saveReturnsAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input = read(fd, [
    'address',
    'instructionsRo',
    'instructionsHu',
    'instructionsEn',
    'costBearer',
    'anpcLink',
  ] as const);
  const v = validateReturnsForm(input);
  if (!v.data) return { ok: false, errors: v.errors as Record<string, string> };
  const file = fd.get('anpcImage');
  if (file instanceof File && file.size > 0) {
    const r = await saveAnpcImage(admin.id, new Uint8Array(await file.arrayBuffer()));
    if (!r.ok) return { ok: false, errors: { anpcImage: r.code } };
  } else if (flag(fd, 'removeAnpcImage')) {
    await saveAnpcImage(admin.id, null);
  }
  await saveReturns(admin.id, v.data);
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** SEO title/description templates per language and page type (S5.1); field names are `ro.product.title`. */
export async function saveSeoTemplatesAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const input: Record<string, Record<string, Record<string, string>>> = {};
  for (const l of LOCALES) {
    for (const type of SEO_PAGE_TYPES) {
      for (const field of ['title', 'description'] as const) {
        const v = fd.get(`${l}.${type}.${field}`);
        ((input[l] ??= {})[type] ??= {})[field] = typeof v === 'string' ? v : '';
      }
    }
  }
  const v = validateSeoTemplates(input);
  if (!v.ok) return { ok: false, errors: v.errors };
  await saveSeoTemplates(admin.id, v.data);
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Logo URL and social profile links for the Organization structured data (S5.2). */
export async function savePresenceAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const v = parsePresenceForm(read(fd, ['logoUrl', 'socialLinks'] as const));
  if (!v.ok) return { ok: false, errors: v.errors };
  await savePresence(admin.id, v.data);
  revalidatePath('/', 'layout');
  return { ok: true };
}

/** Archived-product answer (301/410) and the IndexNow key (S5.3). */
export async function saveIndexingAction(fd: FormData): Promise<SettingsState> {
  const admin = await requireAdmin(area);
  const v = parseIndexingForm(read(fd, ['removedProducts', 'indexNowKey'] as const));
  if (!v.ok) return { ok: false, errors: v.errors };
  await saveIndexing(admin.id, v.data);
  return { ok: true };
}
