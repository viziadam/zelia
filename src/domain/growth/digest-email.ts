/**
 * The morning summary e-mail for the owner (SPEC-GROWTH S6.6): the last 7 days at a glance, what looks wrong,
 * what waits. Always in Hungarian, built from the admin catalogue through `t`. Pure.
 */
import { emailShell, escapeHtml, type EmailColors } from '../email-layout';
import type { Anomaly } from './anomalies';
import type { Kpi, Overview } from './overview';

export type DigestT = (key: string, params?: Record<string, string | number>) => string;

const LOCALE = 'hu';
const num = (n: number) => new Intl.NumberFormat(LOCALE).format(n);
const dec = (n: number, d: number) =>
  new Intl.NumberFormat(LOCALE, { minimumFractionDigits: d, maximumFractionDigits: d }).format(n);

function kpiText(k: Kpi): string {
  if (k.value === null) return '–';
  switch (k.key) {
    case 'ctr':
    case 'conversion':
      return `${dec(k.value / 100, 2)}%`;
    case 'position':
      return dec(k.value / 100, 1);
    case 'revenue':
      return `${dec(k.value / 100, 2)} lei`;
    default:
      return num(k.value);
  }
}

const deltaText = (k: Kpi): string =>
  k.deltaPercent === null ? '' : `${k.deltaPercent > 0 ? '+' : ''}${k.deltaPercent}%`;

/** One finding as a sentence (admin catalogue key `growth.anomaly.<rule>`). */
export function describeAnomaly(a: Anomaly, t: DigestT): string {
  const d = a.data;
  if (a.rule === 'cwv_worse') {
    const metric = String(d.metric);
    const cur = Number(d.current);
    return t('growth.anomaly.cwv_worse', {
      metric,
      value: metric === 'CLS' ? dec(cur, 2) : `${num(Math.round(cur))} ms`,
      rating: t(`seo.speed.rating.${String(d.rating)}`),
    });
  }
  return t(`growth.anomaly.${a.rule}`, d);
}

export type DigestMail = { subject: string; preheader: string; html: string; text: string };

export function renderDigest(a: {
  brand: string;
  day: string;
  adminUrl: string;
  settingsUrl: string;
  overview: Pick<Overview, 'kpis' | 'range'>;
  anomalies: Anomaly[];
  newOrders: number;
  t: DigestT;
  colors: EmailColors;
}): DigestMail {
  const { t, colors: c } = a;
  const subject = t('digest.subject', { brand: a.brand, day: a.day });
  const preheader = a.anomalies.length
    ? t('digest.preheaderFindings', { count: a.anomalies.length })
    : t('digest.preheaderQuiet');
  const period = t('digest.period', { from: a.overview.range.from, to: a.overview.range.to });
  const kpis = a.overview.kpis.map((k) => ({
    label: t(`growth.kpi.${k.key}`),
    value: kpiText(k),
    delta: deltaText(k),
  }));
  const findings = a.anomalies.map((x) => ({
    severity: t(`digest.severity.${x.severity}`),
    text: describeAnomaly(x, t),
    critical: x.severity === 'critical',
  }));
  const orders = a.newOrders > 0 ? t('digest.newOrders', { count: a.newOrders }) : null;

  const text = [
    t('digest.greeting'),
    period,
    '',
    ...kpis.map((k) => `${k.label}: ${k.value}${k.delta ? ` (${k.delta})` : ''}`),
    '',
    t('digest.findingsTitle'),
    ...(findings.length
      ? findings.map((f) => `- [${f.severity}] ${f.text}`)
      : [t('digest.noAnomalies')]),
    ...(orders ? ['', orders] : []),
    '',
    `${t('digest.open')}: ${a.adminUrl}`,
    '',
    `${t('digest.footer')} ${a.settingsUrl}`,
  ].join('\n');

  const cell = (s: string, extra = '') =>
    `<td style="padding:6px 0;border-top:1px solid ${c.border};font-size:14px;${extra}">${escapeHtml(s)}</td>`;
  const bodyHtml =
    `<p style="margin:0 0 4px;font-size:16px;">${escapeHtml(t('digest.greeting'))}</p>` +
    `<p style="margin:0 0 16px;font-size:13px;color:${c.muted};">${escapeHtml(period)}</p>` +
    `<table role="presentation" width="100%" cellspacing="0" cellpadding="0">` +
    kpis
      .map(
        (k) =>
          `<tr>${cell(k.label)}${cell(k.value, 'text-align:right;font-weight:600;')}${cell(k.delta, `text-align:right;color:${c.muted};`)}</tr>`,
      )
      .join('') +
    `</table>` +
    `<h2 style="margin:24px 0 8px;font-size:15px;">${escapeHtml(t('digest.findingsTitle'))}</h2>` +
    (findings.length
      ? `<ul style="margin:0;padding-left:18px;font-size:14px;line-height:21px;">` +
        findings
          .map(
            (f) =>
              `<li style="margin-bottom:6px;"><strong style="color:${f.critical ? c.accent : c.text};">${escapeHtml(f.severity)}</strong> ${escapeHtml(f.text)}</li>`,
          )
          .join('') +
        `</ul>`
      : `<p style="margin:0;font-size:14px;color:${c.muted};">${escapeHtml(t('digest.noAnomalies'))}</p>`) +
    (orders ? `<p style="margin:16px 0 0;font-size:14px;">${escapeHtml(orders)}</p>` : '') +
    `<p style="margin:24px 0 0;"><a href="${escapeHtml(a.adminUrl)}" style="display:inline-block;padding:10px 18px;background:${c.text};color:${c.surface};text-decoration:none;font-size:14px;">${escapeHtml(t('digest.open'))}</a></p>`;

  const html = emailShell({
    locale: LOCALE,
    brand: a.brand,
    subject,
    preheader,
    footer: `${t('digest.footer')} ${a.settingsUrl}`,
    bodyHtml,
    colors: c,
  });
  return { subject, preheader, html, text };
}
