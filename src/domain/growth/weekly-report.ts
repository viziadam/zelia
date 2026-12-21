/**
 * The weekly SEO report (S8.4): what changed, what was applied, how earlier changes turned out, and the five
 * things worth doing next. The numbers come from collected data; the model only writes the short summary and
 * sees nothing but the aggregated facts below (no page, product name or address). Pure.
 */
import { emailShell, escapeHtml, type EmailColors } from '../email-layout';
import type { Opportunity, OpportunityRule } from './opportunities';
import type { Kpi } from './overview';

export type DayRange = { from: string; to: string };
export const REPORT_KPIS = ['clicks', 'impressions', 'ctr', 'position'] as const;
export type ReportKpiKey = (typeof REPORT_KPIS)[number];
export type KpiFact = {
  key: ReportKpiKey;
  /** Count, basis points (ctr) or position × 100; null when unknown. */
  value: number | null;
  previous: number | null;
  deltaPercent: number | null;
};

export type WeekFacts = {
  range: DayRange;
  kpis: KpiFact[];
  /** Changes applied this week, by recommendation type. */
  applied: { type: string; count: number }[];
  /** Changes whose 28-day measurement came in this week. */
  outcomes: { improved: number; neutral: number; worsened: number };
  /** Recommendations waiting for a decision. */
  pending: number;
  /** Lessons written this week. */
  learned: number;
};

export type Todo = {
  rule: OpportunityRule;
  locale: string | null;
  /** The public path of the page, or null for a rule that has none. */
  url: string | null;
  /** Estimated extra clicks in 28 days. */
  score: number;
};

export type WeeklyReport = {
  /** The Monday (Bucharest) of the week the report was made in: `YYYY-MM-DD`. */
  week: string;
  generatedAt: string;
  /** The model's short summary; null when no AI was connected or the budget was spent. */
  narrative: string | null;
  facts: WeekFacts;
  todos: Todo[];
};

const DAY = 86_400_000;

/** The Monday of the week a day (`YYYY-MM-DD`) belongs to. */
export function weekKey(day: string): string {
  const d = new Date(`${day}T00:00:00Z`);
  const sinceMonday = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - sinceMonday * DAY).toISOString().slice(0, 10);
}

/** Due once per week, from 08:00 on the first tick of the week (or later, if the worker was down). */
export const isReportDue = (day: string, hour: number, lastWeek: string | null): boolean =>
  hour >= 8 && lastWeek !== weekKey(day);

export function kpiFacts(kpis: readonly Kpi[]): KpiFact[] {
  return REPORT_KPIS.map((key) => {
    const k = kpis.find((x) => x.key === key);
    return {
      key,
      value: k?.value ?? null,
      previous: k?.previous ?? null,
      deltaPercent: k?.deltaPercent ?? null,
    };
  });
}

/** The top opportunities, as to-dos (the list is already ranked; ties keep their order). */
export function pickTodos(list: readonly Opportunity[], limit = 5): Todo[] {
  return [...list]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((o) => ({ rule: o.rule, locale: o.locale, url: o.url, score: o.score }));
}

// ---- what the model gets -------------------------------------------------------------------------------------

const fmt = (kpi: KpiFact, v: number | null): string => {
  if (v === null) return 'unknown';
  if (kpi.key === 'ctr') return `${(v / 100).toFixed(2)}%`;
  if (kpi.key === 'position') return (v / 100).toFixed(1);
  return String(v);
};
const LABEL: Record<ReportKpiKey, string> = {
  clicks: 'Organic clicks',
  impressions: 'Impressions',
  ctr: 'Click-through rate',
  position: 'Average position (lower is better)',
};

/** Aggregated numbers as plain lines: nothing here names a page, a product or a person. */
export function weekFactLines(f: WeekFacts): string[] {
  return [
    `Period: ${f.range.from} to ${f.range.to}`,
    ...f.kpis.map(
      (k) =>
        `${LABEL[k.key]}: ${fmt(k, k.value)} (previous week ${fmt(k, k.previous)}${
          k.deltaPercent === null ? '' : `, ${k.deltaPercent > 0 ? '+' : ''}${k.deltaPercent}%`
        })`,
    ),
    `Changes applied this week: ${
      f.applied.length ? f.applied.map((a) => `${a.type} x${a.count}`).join(', ') : 'none'
    }`,
    `Measured this week (28 days after applying): improved ${f.outcomes.improved}, neutral ${f.outcomes.neutral}, worsened ${f.outcomes.worsened}`,
    `Recommendations waiting for a decision: ${f.pending}`,
    `New lessons learned: ${f.learned}`,
  ];
}

/** Keeps the model's text to a handful of sentences. */
export function limitReport(text: string, maxSentences = 6): string {
  const parts = text
    .replace(/\s+/g, ' ')
    .trim()
    .match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g);
  return (parts ?? [text]).slice(0, maxSentences).join('').trim();
}

// ---- the e-mail ----------------------------------------------------------------------------------------------

export type WeeklyT = (key: string, params?: Record<string, string | number>) => string;
export type WeeklyMail = { subject: string; preheader: string; html: string; text: string };
const LOCALE = 'hu';
const nf = (d = 0) =>
  new Intl.NumberFormat(LOCALE, { minimumFractionDigits: d, maximumFractionDigits: d });

/** A KPI as text for the admin page and the e-mail (Hungarian number format). */
export function kpiText(k: KpiFact): string {
  if (k.value === null) return '–';
  if (k.key === 'ctr') return `${nf(2).format(k.value / 100)}%`;
  if (k.key === 'position') return nf(1).format(k.value / 100);
  return nf().format(k.value);
}
export const deltaText = (k: KpiFact): string =>
  k.deltaPercent === null ? '' : `${k.deltaPercent > 0 ? '+' : ''}${k.deltaPercent}%`;

export function todoText(todo: Todo, t: WeeklyT): string {
  return t('weekly.todo', {
    rule: t(`opp.rule.${todo.rule}`),
    url: todo.url ?? '–',
    score: nf().format(todo.score),
  });
}

export function appliedText(f: WeekFacts, t: WeeklyT): string {
  return f.applied.length
    ? f.applied.map((a) => `${t(`weekly.type.${a.type}`)} ×${a.count}`).join(', ')
    : t('weekly.appliedNone');
}

export function outcomesText(f: WeekFacts, t: WeeklyT): string {
  const o = f.outcomes;
  return o.improved + o.neutral + o.worsened === 0
    ? t('weekly.outcomesNone')
    : t('weekly.outcomes', o);
}

export function renderWeeklyMail(a: {
  brand: string;
  report: WeeklyReport;
  /** Absolute address of the report page and of the opportunities page. */
  reportUrl: string;
  opportunitiesUrl: string;
  settingsUrl: string;
  t: WeeklyT;
  colors: EmailColors;
}): WeeklyMail {
  const { t, colors: c, report: r } = a;
  const subject = t('weekly.subject', { brand: a.brand, week: r.week });
  const preheader = r.narrative ? r.narrative.slice(0, 110) : t('weekly.preheaderNumbers');
  const period = t('weekly.period', { from: r.facts.range.from, to: r.facts.range.to });
  const kpis = r.facts.kpis.map((k) => ({
    label: t(`growth.kpi.${k.key}`),
    value: kpiText(k),
    delta: deltaText(k),
  }));
  const todos = r.todos.map((x) => todoText(x, t));
  const applied = appliedText(r.facts, t);
  const outcomes = outcomesText(r.facts, t);

  const text = [
    t('weekly.greeting'),
    period,
    '',
    ...(r.narrative ? [r.narrative, ''] : []),
    ...kpis.map((k) => `${k.label}: ${k.value}${k.delta ? ` (${k.delta})` : ''}`),
    '',
    `${t('weekly.appliedTitle')}: ${applied}`,
    `${t('weekly.outcomesTitle')}: ${outcomes}`,
    '',
    t('weekly.todoTitle'),
    ...(todos.length ? todos.map((x, i) => `${i + 1}. ${x}`) : [t('weekly.todoNone')]),
    '',
    `${t('weekly.open')}: ${a.reportUrl}`,
    '',
    `${t('weekly.footer')} ${a.settingsUrl}`,
  ].join('\n');

  const cell = (s: string, extra = '') =>
    `<td style="padding:6px 0;border-top:1px solid ${c.border};font-size:14px;${extra}">${escapeHtml(s)}</td>`;
  const h2 = (s: string) => `<h2 style="margin:24px 0 8px;font-size:15px;">${escapeHtml(s)}</h2>`;
  const bodyHtml =
    `<p style="margin:0 0 4px;font-size:16px;">${escapeHtml(t('weekly.greeting'))}</p>` +
    `<p style="margin:0 0 16px;font-size:13px;color:${c.muted};">${escapeHtml(period)}</p>` +
    (r.narrative
      ? `<p style="margin:0 0 16px;font-size:14px;line-height:21px;">${escapeHtml(r.narrative)}</p>`
      : '') +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">` +
    kpis
      .map(
        (k) =>
          `<tr>${cell(k.label)}${cell(k.value, 'text-align:right;font-weight:600;')}${cell(k.delta, `text-align:right;color:${c.muted};`)}</tr>`,
      )
      .join('') +
    `</table>` +
    h2(t('weekly.appliedTitle')) +
    `<p style="margin:0;font-size:14px;">${escapeHtml(applied)}</p>` +
    h2(t('weekly.outcomesTitle')) +
    `<p style="margin:0;font-size:14px;">${escapeHtml(outcomes)}</p>` +
    h2(t('weekly.todoTitle')) +
    (todos.length
      ? `<ol style="margin:0;padding-left:20px;font-size:14px;line-height:21px;">` +
        todos
          .map(
            (x) =>
              `<li style="margin-bottom:6px;"><a href="${escapeHtml(a.opportunitiesUrl)}" style="color:${c.text};">${escapeHtml(x)}</a></li>`,
          )
          .join('') +
        `</ol>`
      : `<p style="margin:0;font-size:14px;color:${c.muted};">${escapeHtml(t('weekly.todoNone'))}</p>`) +
    `<p style="margin:24px 0 0;"><a href="${escapeHtml(a.reportUrl)}" style="display:inline-block;padding:10px 18px;background:${c.text};color:${c.surface};text-decoration:none;font-size:14px;">${escapeHtml(t('weekly.open'))}</a></p>`;

  const html = emailShell({
    locale: LOCALE,
    brand: a.brand,
    subject,
    preheader,
    footer: `${t('weekly.footer')} ${a.settingsUrl}`,
    bodyHtml,
    colors: c,
  });
  return { subject, preheader, html, text };
}
