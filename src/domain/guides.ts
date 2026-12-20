import { slugify } from '@/lib/slug';

/** Guides (blog) admin form, SPEC-GROWTH S5.5. Pure validation; the body is sanitised when rendered and saved. */

export const GUIDE_LOCALES = ['ro', 'hu', 'en'] as const;
export type GuideLocale = (typeof GUIDE_LOCALES)[number];

export type GuideTranslationInput = {
  title: string;
  slug: string;
  excerpt: string;
  body: string;
  seoTitle: string;
  seoDescription: string;
};

export type GuideFormInput = {
  published: boolean;
  author: string;
  coverImageUrl: string;
  /** SKUs, one per line (or comma separated). */
  relatedSkus: string;
  relatedCategoryIds: string[];
  translations: Record<GuideLocale, GuideTranslationInput>;
};

export type GuideTranslationData = {
  title: string;
  slug: string;
  excerpt: string | null;
  body: string;
  seoTitle: string | null;
  seoDescription: string | null;
};

export type GuideData = {
  published: boolean;
  author: string | null;
  coverImageUrl: string | null;
  relatedSkus: string[];
  relatedCategoryIds: string[];
  translations: Record<GuideLocale, GuideTranslationData | null>;
};

export type GuideFormErrors = Record<string, 'required' | 'too_long' | 'invalid'>;

export function emptyGuideForm(): GuideFormInput {
  const t = (): GuideTranslationInput => ({
    title: '',
    slug: '',
    excerpt: '',
    body: '',
    seoTitle: '',
    seoDescription: '',
  });
  return {
    published: false,
    author: '',
    coverImageUrl: '',
    relatedSkus: '',
    relatedCategoryIds: [],
    translations: { ro: t(), hu: t(), en: t() },
  };
}

export function parseSkuList(raw: string): string[] {
  return [...new Set(raw.split(/[\s,;]+/).filter(Boolean))];
}

const SAFE_IMAGE = /^(https:\/\/|http:\/\/|\/(?!\/))\S+$/i;

export function validateGuideForm(input: GuideFormInput): {
  errors: GuideFormErrors;
  data: GuideData | null;
} {
  const errors: GuideFormErrors = {};
  const s = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  const orNull = (v: string) => (v ? v : null);

  const author = s(input.author);
  if (author.length > 120) errors.author = 'too_long';
  const cover = s(input.coverImageUrl);
  if (cover && (cover.length > 500 || !SAFE_IMAGE.test(cover))) errors.coverImageUrl = 'invalid';

  const translation = (l: GuideLocale): GuideTranslationData | null => {
    const x = input.translations?.[l];
    const title = s(x?.title);
    if (!title) return null;
    const prefix = `${l}.`;
    if (title.length > 200) errors[`${prefix}title`] = 'too_long';
    const slug = slugify(s(x?.slug) || title).slice(0, 120);
    if (!slug) errors[`${prefix}slug`] = 'invalid';
    const body = s(x?.body);
    if (!body) errors[`${prefix}body`] = 'required';
    else if (body.length > 100_000) errors[`${prefix}body`] = 'too_long';
    const excerpt = s(x?.excerpt);
    if (excerpt.length > 400) errors[`${prefix}excerpt`] = 'too_long';
    const seoTitle = s(x?.seoTitle);
    if (seoTitle.length > 120) errors[`${prefix}seoTitle`] = 'too_long';
    const seoDescription = s(x?.seoDescription);
    if (seoDescription.length > 320) errors[`${prefix}seoDescription`] = 'too_long';
    return {
      title,
      slug,
      excerpt: orNull(excerpt),
      body,
      seoTitle: orNull(seoTitle),
      seoDescription: orNull(seoDescription),
    };
  };
  const [ro, hu, en] = GUIDE_LOCALES.map(translation);
  if (!ro && !hu && !en) errors['ro.title'] = 'required';
  if (Object.keys(errors).length) return { errors, data: null };
  return {
    errors,
    data: {
      published: Boolean(input.published),
      author: orNull(author),
      coverImageUrl: orNull(cover),
      relatedSkus: parseSkuList(s(input.relatedSkus)),
      relatedCategoryIds: [
        ...new Set((input.relatedCategoryIds ?? []).filter((x) => typeof x === 'string' && x)),
      ],
      translations: { ro: ro ?? null, hu: hu ?? null, en: en ?? null },
    },
  };
}
