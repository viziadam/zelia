/** Admin forms for hero banners and announcement-bar lines (SPEC 5.7). */
import { LOCALES3, type L3Text, emptyL3, type Loc } from './home-block-form';
import { parseLinkSpec } from './home-blocks';
import { localInputToUtc } from './promotion-form';

export type BannerFormInput = {
  linkTo: string;
  enabled: boolean;
  startsAt: string;
  endsAt: string;
  eyebrow: L3Text;
  title: L3Text;
  text: L3Text;
  ctaLabel: L3Text;
  imageAlt: L3Text;
};

export type BannerData = {
  linkTo: string | null;
  enabled: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  translations: Partial<
    Record<
      Loc,
      {
        eyebrow: string | null;
        title: string;
        text: string | null;
        ctaLabel: string | null;
        imageAlt: string | null;
      }
    >
  >;
};

export const emptyBannerForm = (): BannerFormInput => ({
  linkTo: '',
  enabled: true,
  startsAt: '',
  endsAt: '',
  eyebrow: emptyL3(),
  title: emptyL3(),
  text: emptyL3(),
  ctaLabel: emptyL3(),
  imageAlt: emptyL3(),
});

const MAX = { eyebrow: 40, title: 100, text: 240, ctaLabel: 40, imageAlt: 120 } as const;

export function validateBannerForm(
  i: BannerFormInput,
  timeZone: string,
): { errors: Record<string, string>; data: BannerData | null } {
  const errors: Record<string, string> = {};
  const link = i.linkTo.trim();
  if (link && !parseLinkSpec(link)) errors.linkTo = 'invalid';
  const startsAt = i.startsAt.trim() ? localInputToUtc(i.startsAt, timeZone) : null;
  const endsAt = i.endsAt.trim() ? localInputToUtc(i.endsAt, timeZone) : null;
  if (i.startsAt.trim() && !startsAt) errors.startsAt = 'invalid';
  if (i.endsAt.trim() && !endsAt) errors.endsAt = 'invalid';
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime())
    errors.endsAt = 'end_before_start';

  const translations: BannerData['translations'] = {};
  for (const l of LOCALES3) {
    const v = (f: keyof typeof MAX) => (i[f][l] ?? '').trim();
    for (const f of Object.keys(MAX) as (keyof typeof MAX)[])
      if (v(f).length > MAX[f]) errors[`${f}.${l}`] = 'too_long';
    const title = v('title');
    if (!title) {
      if (l === 'ro') errors['title.ro'] = 'required';
      else if (v('eyebrow') || v('text') || v('ctaLabel')) errors[`title.${l}`] = 'required';
      continue;
    }
    translations[l] = {
      eyebrow: v('eyebrow') || null,
      title,
      text: v('text') || null,
      ctaLabel: v('ctaLabel') || null,
      imageAlt: v('imageAlt') || null,
    };
  }
  if (Object.keys(errors).length > 0) return { errors, data: null };
  return {
    errors,
    data: { linkTo: link || null, enabled: i.enabled, startsAt, endsAt, translations },
  };
}

export type TopbarFormInput = {
  text: L3Text;
  enabled: boolean;
  startsAt: string;
  endsAt: string;
};

export type TopbarData = {
  texts: Partial<Record<Loc, string>>;
  enabled: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
};

export const emptyTopbarForm = (): TopbarFormInput => ({
  text: emptyL3(),
  enabled: true,
  startsAt: '',
  endsAt: '',
});

export function validateTopbarForm(
  i: TopbarFormInput,
  timeZone: string,
): { errors: Record<string, string>; data: TopbarData | null } {
  const errors: Record<string, string> = {};
  const texts: Partial<Record<Loc, string>> = {};
  for (const l of LOCALES3) {
    const t = (i.text[l] ?? '').trim();
    if (t.length > 140) errors[`text.${l}`] = 'too_long';
    else if (t) texts[l] = t;
    else if (l === 'ro') errors['text.ro'] = 'required';
  }
  const startsAt = i.startsAt.trim() ? localInputToUtc(i.startsAt, timeZone) : null;
  const endsAt = i.endsAt.trim() ? localInputToUtc(i.endsAt, timeZone) : null;
  if (i.startsAt.trim() && !startsAt) errors.startsAt = 'invalid';
  if (i.endsAt.trim() && !endsAt) errors.endsAt = 'invalid';
  if (startsAt && endsAt && endsAt.getTime() <= startsAt.getTime())
    errors.endsAt = 'end_before_start';
  if (Object.keys(errors).length > 0) return { errors, data: null };
  return { errors, data: { texts, enabled: i.enabled, startsAt, endsAt } };
}
