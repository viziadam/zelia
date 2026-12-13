/**
 * Validation of the admin settings forms (SPEC 5.11, S1.14). Every function takes the raw form
 * strings and returns field error codes (shown through `settings.fieldError.<code>`) or clean data.
 */
import { isRounding, type Rounding } from './margin';
import { validateTrackingTemplate } from './order-tracking';
import { parseBani } from './product-form';
import { isVatMode, type VatMode } from './vat';

type Errors<T> = Partial<Record<keyof T, string>>;
export type Validated<I, D> = { errors: Errors<I>; data: D | null };

const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]{2,}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

const done = <I, D>(errors: Errors<I>, data: D): Validated<I, D> =>
  Object.keys(errors).length > 0 ? { errors, data: null } : { errors, data };

/** Trimmed text with an optional required flag and length limit; records an error code on failure. */
function text<I>(
  errors: Errors<I>,
  field: keyof I,
  raw: string,
  opts: { max: number; required?: boolean },
): string {
  const v = raw.trim();
  if (!v) {
    if (opts.required) errors[field] = 'required';
  } else if (v.length > opts.max) errors[field] = 'too_long';
  else if (CONTROL.test(v.replace(/\r?\n/g, ' '))) errors[field] = 'invalid';
  return v;
}

/** Decimal with `.` or `,`; null when empty or invalid (an error is then recorded). */
function decimal<I>(
  errors: Errors<I>,
  field: keyof I,
  raw: string,
  opts: { min: number; max: number; places?: number; required?: boolean },
): number | null {
  const v = raw.trim().replace(',', '.');
  if (!v) {
    if (opts.required) errors[field] = 'required';
    return null;
  }
  if (!new RegExp(`^\\d{1,9}(\\.\\d{1,${opts.places ?? 2}})?$`).test(v)) {
    errors[field] = 'invalid';
    return null;
  }
  const n = Number(v);
  if (n < opts.min || n > opts.max) {
    errors[field] = 'out_of_range';
    return null;
  }
  return n;
}

function integer<I>(
  errors: Errors<I>,
  field: keyof I,
  raw: string,
  opts: { min: number; max: number; required?: boolean },
): number | null {
  const v = raw.trim();
  if (!v) {
    if (opts.required) errors[field] = 'required';
    return null;
  }
  if (!/^-?\d{1,9}$/.test(v)) {
    errors[field] = 'invalid';
    return null;
  }
  const n = Number(v);
  if (n < opts.min || n > opts.max) {
    errors[field] = 'out_of_range';
    return null;
  }
  return n;
}

function money<I>(errors: Errors<I>, field: keyof I, raw: string): number | null {
  if (!raw.trim()) return null;
  const bani = parseBani(raw);
  if (bani === null) errors[field] = 'invalid';
  return bani;
}

// ───────────── Store and seller ─────────────

export type StoreInput = {
  brandName: string;
  siteUrl: string;
  contactEmail: string;
  contactPhone: string;
  sellerName: string;
  sellerAddress: string;
  sellerTaxId: string;
  sellerVatId: string;
  sellerExId: string;
  sellerEprNumber: string;
};
export type StoreData = StoreInput;

export function validateStoreForm(i: StoreInput): Validated<StoreInput, StoreData> {
  const e: Errors<StoreInput> = {};
  const data: StoreData = {
    brandName: text(e, 'brandName', i.brandName, { max: 60, required: true }),
    siteUrl: '',
    contactEmail: text(e, 'contactEmail', i.contactEmail, { max: 120 }).toLowerCase(),
    contactPhone: text(e, 'contactPhone', i.contactPhone, { max: 30 }),
    sellerName: text(e, 'sellerName', i.sellerName, { max: 200, required: true }),
    sellerAddress: text(e, 'sellerAddress', i.sellerAddress, { max: 300, required: true }),
    sellerTaxId: text(e, 'sellerTaxId', i.sellerTaxId, { max: 40, required: true }),
    sellerVatId: text(e, 'sellerVatId', i.sellerVatId, { max: 40 }),
    sellerExId: text(e, 'sellerExId', i.sellerExId, { max: 40 }),
    sellerEprNumber: text(e, 'sellerEprNumber', i.sellerEprNumber, { max: 40 }),
  };
  if (data.contactEmail && !EMAIL.test(data.contactEmail)) e.contactEmail = 'invalid';

  const url = i.siteUrl.trim().replace(/\/+$/, '');
  if (!url) e.siteUrl = 'required';
  else {
    try {
      const u = new URL(url);
      const plain = (u.pathname === '/' || u.pathname === '') && !u.search && !u.hash;
      if ((u.protocol !== 'https:' && u.protocol !== 'http:') || !plain || u.username)
        e.siteUrl = 'invalid';
      else data.siteUrl = u.origin;
    } catch {
      e.siteUrl = 'invalid';
    }
  }
  return done(e, data);
}

// ───────────── VAT ─────────────

export type VatInput = {
  mode: string;
  ratePercent: string;
  noteRo: string;
  noteHu: string;
  noteEn: string;
};
export type VatData = {
  mode: VatMode;
  rateBps: number;
  notes: { ro: string; hu: string; en: string };
};

export function validateVatForm(i: VatInput): Validated<VatInput, VatData> {
  const e: Errors<VatInput> = {};
  if (!isVatMode(i.mode)) e.mode = 'invalid';
  const pct = decimal(e, 'ratePercent', i.ratePercent, { min: 0, max: 30, required: true });
  if (pct !== null && i.mode === 'OSS_RO_21' && pct === 0) e.ratePercent = 'out_of_range';
  const notes = {
    ro: text(e, 'noteRo', i.noteRo, { max: 500 }),
    hu: text(e, 'noteHu', i.noteHu, { max: 500 }),
    en: text(e, 'noteEn', i.noteEn, { max: 500 }),
  };
  return done(e, {
    mode: i.mode as VatMode,
    rateBps: Math.round((pct ?? 0) * 100),
    notes,
  });
}

// ───────────── Pricing and exchange rates ─────────────

export type PricingInput = {
  marginPercent: string;
  minMarginPercent: string;
  rounding: string;
  costBasis: string;
  fxSource: string;
  manualHufRon: string;
  manualEurRon: string;
};
export type PricingData = {
  marginPercent: number;
  minMarginPercent: number;
  rounding: Rounding;
  costBasis: 'net' | 'gross';
  fxSource: 'BNR' | 'MANUAL';
  manualHufRon: number | null;
  manualEurRon: number | null;
};

export function validatePricingForm(i: PricingInput): Validated<PricingInput, PricingData> {
  const e: Errors<PricingInput> = {};
  const margin = decimal(e, 'marginPercent', i.marginPercent, {
    min: 0,
    max: 99.99,
    required: true,
  });
  const min = decimal(e, 'minMarginPercent', i.minMarginPercent, {
    min: 0,
    max: 99.99,
    required: true,
  });
  if (margin !== null && min !== null && min > margin) e.minMarginPercent = 'min_above_margin';
  if (!isRounding(i.rounding)) e.rounding = 'invalid';
  if (i.costBasis !== 'net' && i.costBasis !== 'gross') e.costBasis = 'invalid';
  if (i.fxSource !== 'BNR' && i.fxSource !== 'MANUAL') e.fxSource = 'invalid';
  const manual = i.fxSource === 'MANUAL';
  const huf = decimal(e, 'manualHufRon', i.manualHufRon, {
    min: 0.0001,
    max: 0.1,
    places: 6,
    required: manual,
  });
  const eur = decimal(e, 'manualEurRon', i.manualEurRon, {
    min: 1,
    max: 20,
    places: 6,
    required: manual,
  });
  return done(e, {
    marginPercent: margin ?? 0,
    minMarginPercent: min ?? 0,
    rounding: i.rounding as Rounding,
    costBasis: i.costBasis as 'net' | 'gross',
    fxSource: i.fxSource as 'BNR' | 'MANUAL',
    manualHufRon: huf,
    manualEurRon: eur,
  });
}

// ───────────── Shipping and payment methods ─────────────

type Names = { ro: string; hu: string | null; en: string | null };
const names = <I>(e: Errors<I>, f: [keyof I, string][], required: boolean): Names => {
  const [ro, hu, en] = f.map(([k, v]) =>
    text(e, k, v, { max: 120, required: k === f[0]![0] && required }),
  );
  return { ro: ro!, hu: hu || null, en: en || null };
};

export type ShippingMethodInput = {
  nameRo: string;
  nameHu: string;
  nameEn: string;
  descriptionRo: string;
  descriptionHu: string;
  descriptionEn: string;
  price: string;
  freeOver: string;
  codFee: string;
  minDays: string;
  maxDays: string;
  cutoffTime: string;
  handlingDays: string;
  enabled: boolean;
};
export type ShippingMethodData = {
  names: Names;
  descriptions: Names;
  priceBani: number;
  freeOverBani: number | null;
  codFeeBani: number;
  minDays: number;
  maxDays: number;
  cutoffTime: string;
  handlingDays: number;
  enabled: boolean;
};

export function validateShippingMethodForm(
  i: ShippingMethodInput,
): Validated<ShippingMethodInput, ShippingMethodData> {
  const e: Errors<ShippingMethodInput> = {};
  const n = names(
    e,
    [
      ['nameRo', i.nameRo],
      ['nameHu', i.nameHu],
      ['nameEn', i.nameEn],
    ],
    true,
  );
  const d = (() => {
    const [ro, hu, en] = [
      text(e, 'descriptionRo', i.descriptionRo, { max: 200 }),
      text(e, 'descriptionHu', i.descriptionHu, { max: 200 }),
      text(e, 'descriptionEn', i.descriptionEn, { max: 200 }),
    ];
    return { ro, hu: hu || null, en: en || null };
  })();
  if (!i.price.trim()) e.price = 'required';
  const price = money(e, 'price', i.price);
  const minDays = integer(e, 'minDays', i.minDays, { min: 0, max: 60, required: true });
  const maxDays = integer(e, 'maxDays', i.maxDays, { min: 0, max: 60, required: true });
  if (minDays !== null && maxDays !== null && minDays > maxDays) e.maxDays = 'min_above_max';
  const handling = integer(e, 'handlingDays', i.handlingDays, { min: 0, max: 30, required: true });
  const cutoff = i.cutoffTime.trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(cutoff)) e.cutoffTime = 'invalid';
  return done(e, {
    names: n,
    descriptions: { ro: d.ro, hu: d.hu, en: d.en } as Names,
    priceBani: price ?? 0,
    freeOverBani: money(e, 'freeOver', i.freeOver),
    codFeeBani: money(e, 'codFee', i.codFee) ?? 0,
    minDays: minDays ?? 0,
    maxDays: maxDays ?? 0,
    cutoffTime: cutoff,
    handlingDays: handling ?? 0,
    enabled: i.enabled,
  });
}

export type PaymentOptionInput = {
  nameRo: string;
  nameHu: string;
  nameEn: string;
  fee: string;
  enabled: boolean;
};
export type PaymentOptionData = { names: Names; feeBani: number; enabled: boolean };

export function validatePaymentOptionForm(
  i: PaymentOptionInput,
): Validated<PaymentOptionInput, PaymentOptionData> {
  const e: Errors<PaymentOptionInput> = {};
  const n = names(
    e,
    [
      ['nameRo', i.nameRo],
      ['nameHu', i.nameHu],
      ['nameEn', i.nameEn],
    ],
    true,
  );
  const fee = money(e, 'fee', i.fee);
  return done(e, { names: n, feeBani: fee ?? 0, enabled: i.enabled });
}

// ───────────── Airline cabin sizes ─────────────

export type CabinInput = {
  airline: string;
  bagType: string;
  heightCm: string;
  widthCm: string;
  depthCm: string;
  weightKg: string;
  enabled: boolean;
};
export type CabinData = {
  airline: string;
  bagType: string;
  heightCm: number;
  widthCm: number;
  depthCm: number;
  weightKg: number | null;
  enabled: boolean;
};

export function validateCabinForm(i: CabinInput): Validated<CabinInput, CabinData> {
  const e: Errors<CabinInput> = {};
  const airline = text(e, 'airline', i.airline, { max: 80, required: true });
  const bagType = text(e, 'bagType', i.bagType, { max: 40, required: true });
  const dim = (k: 'heightCm' | 'widthCm' | 'depthCm') =>
    decimal(e, k, i[k], { min: 1, max: 300, places: 1, required: true });
  const heightCm = dim('heightCm');
  const widthCm = dim('widthCm');
  const depthCm = dim('depthCm');
  const weightKg = decimal(e, 'weightKg', i.weightKg, { min: 0.1, max: 100, places: 1 });
  return done(e, {
    airline,
    bagType,
    heightCm: heightCm ?? 0,
    widthCm: widthCm ?? 0,
    depthCm: depthCm ?? 0,
    weightKg,
    enabled: i.enabled,
  });
}

// ───────────── E-mail (SMTP) and Stripe ─────────────

export type EmailInput = {
  host: string;
  port: string;
  user: string;
  /** Empty keeps the stored password. */
  password: string;
  from: string;
  bcc: string;
};
export type EmailData = {
  host: string | null;
  port: number | null;
  user: string | null;
  password: string | null;
  from: string | null;
  bcc: string | null;
};

const HOST = /^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;
const SENDER = /^(?:[^<>\r\n]{1,80}\s)?<[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}>$/;

export function validateEmailForm(i: EmailInput): Validated<EmailInput, EmailData> {
  const e: Errors<EmailInput> = {};
  const host = i.host.trim();
  if (host && !HOST.test(host)) e.host = 'invalid';
  const port = integer(e, 'port', i.port, { min: 1, max: 65535 });
  const user = text(e, 'user', i.user, { max: 120 });
  if (i.password.length > 200) e.password = 'too_long';
  const from = i.from.trim();
  if (from && !(EMAIL.test(from) || SENDER.test(from))) e.from = 'invalid';
  const bcc = i.bcc.trim();
  if (bcc && !EMAIL.test(bcc)) e.bcc = 'invalid';
  return done(e, {
    host: host || null,
    port,
    user: user || null,
    password: i.password === '' ? null : i.password,
    from: from || null,
    bcc: bcc || null,
  });
}

export type StripeInput = { secretKey: string; webhookSecret: string };
export type StripeData = { secretKey: string | null; webhookSecret: string | null };

export function validateStripeForm(i: StripeInput): Validated<StripeInput, StripeData> {
  const e: Errors<StripeInput> = {};
  const secretKey = i.secretKey.trim();
  const webhookSecret = i.webhookSecret.trim();
  if (secretKey && !/^[sr]k_(test|live)_[A-Za-z0-9]{20,200}$/.test(secretKey))
    e.secretKey = 'invalid';
  if (webhookSecret && !/^whsec_[A-Za-z0-9]{20,200}$/.test(webhookSecret))
    e.webhookSecret = 'invalid';
  return done(e, { secretKey: secretKey || null, webhookSecret: webhookSecret || null });
}

// ───────────── Tracking codes ─────────────

export type TrackingInput = { ga4Id: string; metaPixelId: string };
export type TrackingData = { ga4Id: string | null; metaPixelId: string | null };

/** Google Analytics 4 measurement ID (`G-XXXX`) and Meta Pixel ID (digits); empty = off. */
export function validateTrackingForm(i: TrackingInput): Validated<TrackingInput, TrackingData> {
  const e: Errors<TrackingInput> = {};
  const ga4Id = i.ga4Id.trim().toUpperCase();
  const metaPixelId = i.metaPixelId.trim();
  if (ga4Id && !/^G-[A-Z0-9]{4,14}$/.test(ga4Id)) e.ga4Id = 'invalid';
  if (metaPixelId && !/^\d{8,20}$/.test(metaPixelId)) e.metaPixelId = 'invalid';
  return done(e, { ga4Id: ga4Id || null, metaPixelId: metaPixelId || null });
}

// ───────────── Holidays and stock hint ─────────────

export type MiscInput = { holidays: string; limitedThreshold: string; glsTrackingUrl: string };
export type MiscData = {
  holidays: string[];
  limitedThreshold: number;
  glsTrackingUrl: string | null;
};

export function validateMiscForm(i: MiscInput): Validated<MiscInput, MiscData> {
  const e: Errors<MiscInput> = {};
  const days = new Set<string>();
  for (const part of i.holidays.split(/[\s,;]+/).filter(Boolean)) {
    const d = new Date(`${part}T00:00:00Z`);
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(part) ||
      Number.isNaN(d.getTime()) ||
      d.toISOString().slice(0, 10) !== part
    ) {
      e.holidays = 'invalid';
      break;
    }
    days.add(part);
  }
  if (days.size > 120) e.holidays = 'too_long';
  const threshold = integer(e, 'limitedThreshold', i.limitedThreshold, {
    min: 0,
    max: 100,
    required: true,
  });
  const template = validateTrackingTemplate(i.glsTrackingUrl);
  if (!template.ok) e.glsTrackingUrl = 'invalid';
  return done(e, {
    holidays: [...days].sort(),
    limitedThreshold: threshold ?? 0,
    glsTrackingUrl: template.ok ? template.value : null,
  });
}
