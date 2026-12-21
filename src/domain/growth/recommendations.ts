/**
 * Recommendation inbox rules (SPEC-GROWTH ch. 3-4, S7.4): which kinds of recommendation exist and how risky they
 * are, the lifecycle of one, and the autopilot levels with their hard bans. Pure; the server applies the changes.
 */

export const RECOMMENDATION_AREAS = [
  'seo',
  'content',
  'translation',
  'email',
  'social',
  'ads',
  'cro',
  'tech',
] as const;
export type RecommendationArea = (typeof RECOMMENDATION_AREAS)[number];

export const RISKS = ['low', 'medium', 'high'] as const;
export type Risk = (typeof RISKS)[number];

export const REC_STATUSES = [
  'new',
  'approved',
  'applied',
  'measured',
  'rejected',
  'reverted',
  'expired',
] as const;
export type RecStatus = (typeof REC_STATUSES)[number];

/** The areas the owner sets an autopilot level for (SPEC-GROWTH ch. 4). */
export const AUTOPILOT_AREAS = [
  'seo_meta',
  'alt_text',
  'translation',
  'category_text',
  'email',
  'social',
  'ads',
] as const;
export type AutopilotArea = (typeof AUTOPILOT_AREAS)[number];
export type AutopilotLevel = 0 | 1 | 2 | 3;

export type RecTypeDef = {
  area: RecommendationArea;
  risk: Risk;
  /** The autopilot area whose level governs this type; null = no autopilot at all (always a human decision). */
  autopilot: AutopilotArea | null;
  /**
   * May level 3 apply it without a human? Only the four low-risk types of the spec: missing alt text, missing meta
   * description, 404 to a clear 301, and a missing translation as a DRAFT (never published by the machine).
   */
  autoApply: boolean;
};

export const RECOMMENDATION_TYPES = {
  missing_alt_text: { area: 'seo', risk: 'low', autopilot: 'alt_text', autoApply: true },
  missing_meta_description: { area: 'seo', risk: 'low', autopilot: 'seo_meta', autoApply: true },
  redirect_404: { area: 'seo', risk: 'low', autopilot: 'seo_meta', autoApply: true },
  translation_draft: {
    area: 'translation',
    risk: 'low',
    autopilot: 'translation',
    autoApply: true,
  },
  meta_rewrite: { area: 'seo', risk: 'medium', autopilot: 'seo_meta', autoApply: false },
  internal_link: { area: 'seo', risk: 'medium', autopilot: 'seo_meta', autoApply: false },
  category_text: { area: 'content', risk: 'medium', autopilot: 'category_text', autoApply: false },
  guide_idea: { area: 'content', risk: 'medium', autopilot: 'category_text', autoApply: false },
  email_campaign: { area: 'email', risk: 'high', autopilot: 'email', autoApply: false },
  social_post: { area: 'social', risk: 'high', autopilot: 'social', autoApply: false },
  ad_campaign: { area: 'ads', risk: 'high', autopilot: 'ads', autoApply: false },
  price_change: { area: 'cro', risk: 'high', autopilot: null, autoApply: false },
  discount: { area: 'cro', risk: 'high', autopilot: null, autoApply: false },
  legal_page: { area: 'tech', risk: 'high', autopilot: null, autoApply: false },
} as const satisfies Record<string, RecTypeDef>;
export type RecType = keyof typeof RECOMMENDATION_TYPES;
export const REC_TYPES = Object.keys(RECOMMENDATION_TYPES) as RecType[];
export const isRecType = (v: unknown): v is RecType =>
  typeof v === 'string' && Object.hasOwn(RECOMMENDATION_TYPES, v);

// ---- lifecycle ----------------------------------------------------------------------------------------------

export type RecAction = 'approve' | 'apply' | 'reject' | 'measure' | 'revert' | 'expire';

const TRANSITIONS: Record<RecStatus, Partial<Record<RecAction, RecStatus>>> = {
  new: { approve: 'approved', reject: 'rejected', expire: 'expired' },
  approved: { apply: 'applied', reject: 'rejected' },
  applied: { measure: 'measured', revert: 'reverted' },
  measured: { revert: 'reverted' },
  rejected: {},
  reverted: {},
  expired: {},
};

/** The status an action leads to, or null when the action is not allowed in the current status. */
export const nextStatus = (status: RecStatus, action: RecAction): RecStatus | null =>
  TRANSITIONS[status][action] ?? null;

export const canDo = (status: RecStatus, action: RecAction): boolean =>
  nextStatus(status, action) !== null;

/** Applied changes are measured after 28 days (SPEC-GROWTH ch. 3). */
export const MEASURE_AFTER_DAYS = 28;
export const measureAtFor = (appliedAt: Date): Date =>
  new Date(appliedAt.getTime() + MEASURE_AFTER_DAYS * 86_400_000);

/** A suggestion nobody decided on for this long is stale and expires. */
export const EXPIRE_AFTER_DAYS = 30;
export const isStale = (createdAt: Date, now: Date, days = EXPIRE_AFTER_DAYS): boolean =>
  now.getTime() - createdAt.getTime() > days * 86_400_000;

export const isFinal = (s: RecStatus): boolean => Object.keys(TRANSITIONS[s]).length === 0;

// ---- autopilot ----------------------------------------------------------------------------------------------

/**
 * The highest level an area may have. 3 (automatic, with notification and one-click undo) exists only where at
 * least one low-risk, auto-applicable type lives; e-mail, social and ads stop at 2 because everything that goes
 * to customers, costs money or touches prices, discounts and legal text needs a human.
 */
export function maxAutopilotLevel(area: AutopilotArea): AutopilotLevel {
  const hasAuto = Object.values(RECOMMENDATION_TYPES).some(
    (t: RecTypeDef) => t.autopilot === area && t.autoApply && t.risk === 'low',
  );
  return hasAuto ? 3 : 2;
}

export type AutopilotSettings = Record<AutopilotArea, AutopilotLevel>;

/** Everything starts at 1: suggestions only. */
export const defaultAutopilot = (): AutopilotSettings =>
  Object.fromEntries(AUTOPILOT_AREAS.map((a) => [a, 1])) as AutopilotSettings;

const isLevel = (n: unknown): n is AutopilotLevel => n === 0 || n === 1 || n === 2 || n === 3;

/** Stored settings: anything invalid or above the area's maximum falls back (to the maximum / the default). */
export function parseAutopilot(raw: unknown): AutopilotSettings {
  const out = defaultAutopilot();
  if (!raw || typeof raw !== 'object') return out;
  for (const a of AUTOPILOT_AREAS) {
    const v = (raw as Record<string, unknown>)[a];
    if (isLevel(v)) out[a] = Math.min(v, maxAutopilotLevel(a)) as AutopilotLevel;
  }
  return out;
}

export type AutopilotFormResult =
  | { ok: true; value: AutopilotSettings }
  | { ok: false; errors: Record<string, 'invalid' | 'level_not_allowed'> };

/** The form: a level above the area's maximum is REFUSED (the UI disables it, the server enforces it). */
export function parseAutopilotForm(f: Record<string, string>): AutopilotFormResult {
  const value = defaultAutopilot();
  const errors: Record<string, 'invalid' | 'level_not_allowed'> = {};
  for (const a of AUTOPILOT_AREAS) {
    const n = Number(f[a]);
    if (!isLevel(n) || f[a] === '' || f[a] === undefined) {
      errors[a] = 'invalid';
      continue;
    }
    if (n > maxAutopilotLevel(a)) {
      errors[a] = 'level_not_allowed';
      continue;
    }
    value[a] = n;
  }
  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}

/**
 * What the autopilot does with a new recommendation of this type:
 * `suggest` (level 0/1: it only lands in the inbox), `draft` (level 2: the text is prepared, a human approves),
 * `auto_apply` (level 3, and only for low-risk auto-applicable types).
 * Types without an autopilot area (price, discount, legal) are always `suggest`. Level 0 is `off`.
 */
export type AutoAction = 'off' | 'suggest' | 'draft' | 'auto_apply';
export function autoAction(settings: AutopilotSettings, type: RecType): AutoAction {
  const def: RecTypeDef = RECOMMENDATION_TYPES[type];
  if (def.autopilot === null) return 'suggest';
  const level = Math.min(settings[def.autopilot], maxAutopilotLevel(def.autopilot));
  if (level === 0) return 'off';
  if (level >= 3 && def.autoApply && def.risk === 'low') return 'auto_apply';
  if (level >= 2) return 'draft';
  return 'suggest';
}
