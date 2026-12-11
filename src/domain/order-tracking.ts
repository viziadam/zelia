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
