/**
 * The content factory (S9.6): the shared list of planned and drafted content. Pure rules: statuses, who may approve
 * what, versions, comments, the publication day and the guide body checks. No I/O, no AI.
 */
import { GUIDE_LOCALES, validateGuideForm, type GuideFormInput } from '@/domain/guides';
import { addDays } from './calendar';
import { CAMPAIGN_CHANNELS } from './campaign';

/** The channels of a content item; only guides are written in the factory, the rest have their own editors. */
export const CONTENT_CHANNELS = ['guide', ...CAMPAIGN_CHANNELS] as const;
export type ContentChannel = (typeof CONTENT_CHANNELS)[number];
export const isContentChannel = (v: unknown): v is ContentChannel =>
  CONTENT_CHANNELS.includes(v as ContentChannel);

export const CONTENT_STATUSES = [
  'idea',
  'draft',
  'approved',
  'scheduled',
  'published',
  'rejected',
] as const;
export type ContentStatus = (typeof CONTENT_STATUSES)[number];

const NEXT: Record<ContentStatus, readonly ContentStatus[]> = {
  idea: ['draft', 'rejected'],
  draft: ['approved', 'rejected'],
  approved: ['scheduled'],
  scheduled: ['published', 'approved'],
  published: [],
  rejected: ['idea'],
};
export const canMoveContent = (from: ContentStatus, to: ContentStatus): boolean =>
  NEXT[from].includes(to);
export const isContentEditable = (s: ContentStatus): boolean => s === 'idea' || s === 'draft';

/** The channels the factory writes itself. */
export const isWrittenHere = (channel: string): boolean => channel === 'guide';

export type ApprovalRisk = 'low' | 'high';
/**
 * What approving a draft sets in motion. A guide is only filed as an unpublished guide (publishing is a separate,
 * dated step), so approving it is low risk; mail, posts and ads reach people or cost money: high, never in bulk.
 */
export const approvalRisk = (channel: string): ApprovalRisk =>
  channel === 'guide' ? 'low' : 'high';

export type GuideBody = {
  title: string;
  excerpt: string;
  /** The page-HTML subset the guide page renders (sanitised on render). */
  body: string;
  seoTitle: string;
  seoDescription: string;
};
export const EMPTY_GUIDE_BODY: GuideBody = {
  title: '',
  excerpt: '',
  body: '',
  seoTitle: '',
  seoDescription: '',
};

/** Reads a stored JSON value as a guide body; missing fields become empty. */
export function parseGuideBody(raw: unknown): GuideBody {
  const o =
    raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const s = (k: keyof GuideBody) => (typeof o[k] === 'string' ? (o[k] as string) : '');
  return {
    title: s('title'),
    excerpt: s('excerpt'),
    body: s('body'),
    seoTitle: s('seoTitle'),
    seoDescription: s('seoDescription'),
  };
}

/** The guide form the existing Guides module validates and saves: one language, unpublished. */
export function guideFormOf(body: GuideBody, locale: string): GuideFormInput {
  const empty = { title: '', slug: '', excerpt: '', body: '', seoTitle: '', seoDescription: '' };
  const filled = { ...body, slug: '' };
  return {
    published: false,
    author: '',
    coverImageUrl: '',
    relatedSkus: '',
    relatedCategoryIds: [],
    translations: {
      ro: locale === 'ro' ? filled : empty,
      hu: locale === 'hu' ? filled : empty,
      en: locale === 'en' ? filled : empty,
    },
  };
}

/** Problems of a guide body (field codes like `title`, `body`), using the Guides module's own rules. */
export function guideBodyErrors(body: GuideBody, locale: string): Record<string, string> {
  if (!(GUIDE_LOCALES as readonly string[]).includes(locale)) return { locale: 'invalid' };
  const { errors } = validateGuideForm(guideFormOf(body, locale));
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(errors))
    out[k.replace(/^\w\w\./, '')] = v;
  if (!body.title.trim()) out.title = 'required';
  return out;
}

// ---- versions and comments ----------------------------------------------------------------------------------------

export const MAX_VERSIONS = 20;
export type ContentVersion = {
  at: string;
  /** An admin id, or `ai`. */
  by: string;
  kind: 'ai' | 'edit' | 'restore';
  body: GuideBody;
};

export function parseVersions(raw: unknown): ContentVersion[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((v) => {
    if (!v || typeof v !== 'object') return [];
    const o = v as Record<string, unknown>;
    if (typeof o.at !== 'string' || typeof o.by !== 'string') return [];
    const kind = o.kind === 'ai' || o.kind === 'restore' ? o.kind : 'edit';
    return [{ at: o.at, by: o.by, kind, body: parseGuideBody(o.body) }];
  });
}

/** Newest last; only the latest versions are kept. An unchanged body adds nothing. */
export function pushVersion(
  versions: readonly ContentVersion[],
  entry: ContentVersion,
): ContentVersion[] {
  const last = versions.at(-1);
  if (last && JSON.stringify(last.body) === JSON.stringify(entry.body)) return [...versions];
  return [...versions, entry].slice(-MAX_VERSIONS);
}

export type ContentComment = { at: string; by: string; name: string; text: string };
export const MAX_COMMENT = 1000;

export function parseComments(raw: unknown): ContentComment[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((c) => {
    if (!c || typeof c !== 'object') return [];
    const o = c as Record<string, unknown>;
    if (typeof o.at !== 'string' || typeof o.text !== 'string') return [];
    return [
      {
        at: o.at,
        by: typeof o.by === 'string' ? o.by : '',
        name: typeof o.name === 'string' ? o.name : '',
        text: o.text,
      },
    ];
  });
}

export function addComment(
  comments: readonly ContentComment[],
  c: ContentComment,
): { ok: true; comments: ContentComment[] } | { ok: false; error: 'required' | 'too_long' } {
  const text = c.text.trim();
  if (!text) return { ok: false, error: 'required' };
  if (text.length > MAX_COMMENT) return { ok: false, error: 'too_long' };
  return { ok: true, comments: [...comments, { ...c, text }] };
}

// ---- dates --------------------------------------------------------------------------------------------------------

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (s: string): boolean =>
  DAY_RE.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

export const MAX_DAYS_AHEAD = 180;

/** Whether a publication day is acceptable: a real day, today or later, within half a year. */
export function checkPublishDay(day: string, today: string): 'ok' | 'invalid' | 'past' | 'too_far' {
  if (!isDay(day)) return 'invalid';
  if (day < today) return 'past';
  if (day > addDays(today, MAX_DAYS_AHEAD)) return 'too_far';
  return 'ok';
}

/** Items that may be moved on the calendar (dragged to another day). */
export const canReschedule = (s: ContentStatus): boolean =>
  s === 'idea' || s === 'draft' || s === 'approved' || s === 'scheduled';

/** A scheduled guide whose day has come goes live. */
export const isDue = (d: { status: string; plannedOn: string | null }, today: string): boolean =>
  d.status === 'scheduled' && d.plannedOn !== null && d.plannedOn <= today;

/** Bulk approval: only drafts of a low-risk channel that have no open problem. */
export function bulkApprovable(d: {
  status: string;
  channel: string;
  issues: readonly string[];
}): boolean {
  return d.status === 'draft' && approvalRisk(d.channel) === 'low' && d.issues.length === 0;
}
