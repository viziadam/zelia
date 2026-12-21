/** The campaign object (S9.2): goal, period, channels, offer, UTM name and budget. Pure. */
import { parseRon } from './segments';

export const CAMPAIGN_CHANNELS = [
  'email',
  'social_fb',
  'social_ig',
  'ads_google',
  'ads_meta',
] as const;
export type CampaignChannel = (typeof CAMPAIGN_CHANNELS)[number];
export const CAMPAIGN_STATUSES = ['draft', 'planned', 'running', 'done', 'cancelled'] as const;
export type CampaignStatus = (typeof CAMPAIGN_STATUSES)[number];
export const CAMPAIGN_GOALS = [
  'sales',
  'new_customers',
  'repeat',
  'awareness',
  'clearance',
] as const;
export type CampaignGoal = (typeof CAMPAIGN_GOALS)[number];

const NEXT: Record<CampaignStatus, readonly CampaignStatus[]> = {
  draft: ['planned', 'cancelled'],
  planned: ['running', 'draft', 'cancelled'],
  running: ['done', 'cancelled'],
  done: [],
  cancelled: ['draft'],
};
export const canMoveCampaign = (from: CampaignStatus, to: CampaignStatus): boolean =>
  NEXT[from].includes(to);
export const nextCampaignStatuses = (s: CampaignStatus): readonly CampaignStatus[] => NEXT[s];

/** `black-friday-2026-11`: lower case, no accents, dashes, plus the start month so a name can be reused yearly. */
export function utmCampaignSlug(name: string, start: string): string {
  const base = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
  return `${base || 'campaign'}-${start.slice(0, 7)}`;
}

export type CampaignForm = {
  name: string;
  goal: string;
  startAt: string;
  endAt: string;
  channels: string[];
  /** RON, as typed. */
  budget: string;
  segmentId: string;
  couponId: string;
  promotionId: string;
};

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: string) =>
  DATE_RE.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);

export type CampaignData = {
  name: string;
  goal: CampaignGoal;
  startAt: string;
  endAt: string;
  channels: CampaignChannel[];
  budgetBani: number | null;
  segmentId: string | null;
  couponId: string | null;
  promotionId: string | null;
  utmCampaign: string;
};

export function validateCampaignForm(raw: CampaignForm): {
  errors: Record<string, string>;
  data: CampaignData | null;
} {
  const errors: Record<string, string> = {};
  const name = raw.name.trim();
  if (!name) errors.name = 'required';
  else if (name.length > 100) errors.name = 'too_long';
  const goal = (CAMPAIGN_GOALS as readonly string[]).includes(raw.goal)
    ? (raw.goal as CampaignGoal)
    : null;
  if (!goal) errors.goal = 'invalid';
  if (!validDate(raw.startAt)) errors.startAt = 'invalid';
  if (!validDate(raw.endAt)) errors.endAt = 'invalid';
  else if (validDate(raw.startAt) && raw.endAt < raw.startAt) errors.endAt = 'end_before_start';
  const channels = [...new Set(raw.channels)].filter((c): c is CampaignChannel =>
    (CAMPAIGN_CHANNELS as readonly string[]).includes(c),
  );
  if (!channels.length) errors.channels = 'required';
  const budget = parseRon(raw.budget);
  if (budget === 'bad') errors.budget = 'invalid';
  if (Object.keys(errors).length || !goal) return { errors, data: null };
  return {
    errors: {},
    data: {
      name,
      goal,
      startAt: raw.startAt,
      endAt: raw.endAt,
      channels,
      budgetBani: budget as number | null,
      segmentId: raw.segmentId || null,
      couponId: raw.couponId || null,
      promotionId: raw.promotionId || null,
      utmCampaign: utmCampaignSlug(name, raw.startAt),
    },
  };
}
