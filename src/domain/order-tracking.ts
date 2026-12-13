/** Validation of the shipping details the operator types in (tracking number, carrier, link). */

export type TrackingInput = { trackingNumber: string; carrier: string; trackingUrl: string };
export type TrackingData = {
  trackingNumber: string;
  carrier: string | null;
  trackingUrl: string | null;
};
export type TrackingErrors = Partial<
  Record<keyof TrackingInput, 'required' | 'too_long' | 'invalid'>
>;

const MAX_NUMBER = 60;
const MAX_CARRIER = 60;
const MAX_URL = 300;
const CONTROL = /[\u0000-\u001f\u007f]/;

export function validateTracking(input: TrackingInput): {
  errors: TrackingErrors;
  data: TrackingData | null;
} {
  const errors: TrackingErrors = {};
  const trackingNumber = input.trackingNumber.trim();
  const carrier = input.carrier.trim();
  const trackingUrl = input.trackingUrl.trim();

  if (!trackingNumber) errors.trackingNumber = 'required';
  else if (trackingNumber.length > MAX_NUMBER) errors.trackingNumber = 'too_long';
  else if (CONTROL.test(trackingNumber)) errors.trackingNumber = 'invalid';

  if (carrier.length > MAX_CARRIER) errors.carrier = 'too_long';
  else if (CONTROL.test(carrier)) errors.carrier = 'invalid';

  if (trackingUrl) {
    if (trackingUrl.length > MAX_URL) errors.trackingUrl = 'too_long';
    else {
      let ok = false;
      try {
        const u = new URL(trackingUrl);
        ok = u.protocol === 'https:' || u.protocol === 'http:';
      } catch {
        ok = false;
      }
      if (!ok) errors.trackingUrl = 'invalid';
    }
  }
  if (Object.keys(errors).length > 0) return { errors, data: null };
  return {
    errors,
    data: { trackingNumber, carrier: carrier || null, trackingUrl: trackingUrl || null },
  };
}

/** The carrier the ship form suggests: the supplier ships with GLS. */
export const DEFAULT_CARRIER = 'GLS';

/**
 * The supplier ships with GLS. TODO(owner-decision): confirm the GLS tracking address; the owner can
 * change it in the settings (Misc), `{number}` stands for the tracking number.
 */
export const DEFAULT_GLS_TRACKING_URL =
  'https://gls-group.com/EU/en/parcel-tracking?match={number}';

const TEMPLATE_MAX = 300;

/** A tracking-link template: an https address with exactly one `{number}`. Empty means "use the default". */
export function validateTrackingTemplate(
  raw: string,
): { ok: true; value: string | null } | { ok: false } {
  const value = raw.trim();
  if (!value) return { ok: true, value: null };
  if (value.length > TEMPLATE_MAX || value.split('{number}').length !== 2) return { ok: false };
  try {
    if (new URL(value.replace('{number}', 'X')).protocol !== 'https:') return { ok: false };
  } catch {
    return { ok: false };
  }
  return { ok: true, value };
}

const isHttpUrl = (v: string): boolean => {
  try {
    const p = new URL(v).protocol;
    return p === 'https:' || p === 'http:';
  } catch {
    return false;
  }
};

/**
 * The link a customer follows to see the parcel: an explicit http(s) link wins; otherwise GLS parcels
 * (no carrier named, or a name containing "GLS") get the link built from the tracking number.
 */
export function resolveTrackingUrl(
  order: { trackingNumber: string | null; carrier: string | null; trackingUrl: string | null },
  glsTemplate: string = DEFAULT_GLS_TRACKING_URL,
): string | null {
  const explicit = order.trackingUrl?.trim();
  if (explicit && isHttpUrl(explicit)) return explicit;
  const number = order.trackingNumber?.trim();
  if (!number) return null;
  const carrier = order.carrier?.trim() ?? '';
  if (carrier && !/gls/i.test(carrier)) return null;
  return glsTemplate.replace('{number}', encodeURIComponent(number));
}
