/** Romanian address and phone rules for the checkout (SPEC 4.6). */

/** The 41 counties and the municipality of București, as shown in the drop-down and stored on orders. */
export const COUNTIES = [
  'Alba',
  'Arad',
  'Argeș',
  'Bacău',
  'Bihor',
  'Bistrița-Năsăud',
  'Botoșani',
  'Brașov',
  'Brăila',
  'București',
  'Buzău',
  'Caraș-Severin',
  'Călărași',
  'Cluj',
  'Constanța',
  'Covasna',
  'Dâmbovița',
  'Dolj',
  'Galați',
  'Giurgiu',
  'Gorj',
  'Harghita',
  'Hunedoara',
  'Ialomița',
  'Iași',
  'Ilfov',
  'Maramureș',
  'Mehedinți',
  'Mureș',
  'Neamț',
  'Olt',
  'Prahova',
  'Satu Mare',
  'Sălaj',
  'Sibiu',
  'Suceava',
  'Teleorman',
  'Timiș',
  'Tulcea',
  'Vaslui',
  'Vâlcea',
  'Vrancea',
] as const;

export const isCounty = (v: string): boolean => (COUNTIES as readonly string[]).includes(v);

export const isPostalCode = (v: string): boolean => /^\d{6}$/.test(v);

/**
 * Romanian phone number to E.164 ("+40721234567"), or null. Accepts 07xx…, +40 7xx…, 0040…, a bare
 * nine-digit national number, with spaces, dots, dashes and brackets. Mobile (7) and landline (2, 3).
 */
export function normalizeRoPhone(raw: string): string | null {
  const compact = raw.replace(/[\s().-]/g, '');
  if (!/^\+?\d+$/.test(compact)) return null;
  let national: string;
  if (compact.startsWith('+40')) national = compact.slice(3);
  else if (compact.startsWith('0040')) national = compact.slice(4);
  else if (compact.startsWith('0')) national = compact.slice(1);
  else if (compact.startsWith('+')) return null;
  else national = compact;
  return /^[237]\d{8}$/.test(national) ? `+40${national}` : null;
}
