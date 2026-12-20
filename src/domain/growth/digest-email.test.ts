import { describe, expect, it } from 'vitest';
import { renderDigest, type DigestT } from './digest-email';
import type { Overview } from './overview';

const t: DigestT = (key, params) => `${key}${params ? ' ' + JSON.stringify(params) : ''}`;
const colors = {
  bg: '#fff',
  surface: '#fff',
  text: '#000',
  muted: '#666',
  border: '#ddd',
  accent: '#a00',
};

const overview: Pick<Overview, 'kpis' | 'range'> = {
  range: { from: '2026-12-13', to: '2026-12-19' },
  kpis: [
    { key: 'clicks', value: 1200, previous: 1000, deltaPercent: 20, betterWhen: 'up' },
    { key: 'ctr', value: 467, previous: 500, deltaPercent: -7, betterWhen: 'up' },
    { key: 'position', value: 810, previous: null, deltaPercent: null, betterWhen: 'down' },
    { key: 'revenue', value: 146993, previous: 100000, deltaPercent: 47, betterWhen: 'up' },
  ],
};

const base = {
  brand: 'Zelia',
  day: '2026-12-20',
  adminUrl: 'https://shop.example/admin/growth',
  settingsUrl: 'https://shop.example/admin/growth/digest',
  overview,
  newOrders: 2,
  t,
  colors,
};

describe('renderDigest', () => {
  it('has a subject with the brand and the day, and lists the KPIs with their change', () => {
    const m = renderDigest({ ...base, anomalies: [] });
    expect(m.subject).toContain('Zelia');
    expect(m.subject).toContain('2026-12-20');
    expect(m.text).toContain('1200');
    expect(m.text).toContain('+20%');
    expect(m.text).toContain('4,67%');
    expect(m.text).toContain('8,1');
    expect(m.text).toContain('1469,93');
    expect(m.html).toContain('1200');
  });

  it('says so when there is nothing to report', () => {
    const m = renderDigest({ ...base, anomalies: [] });
    expect(m.text).toContain('digest.noAnomalies');
  });

  it('lists the findings, critical ones marked, and escapes names from the data', () => {
    const m = renderDigest({
      ...base,
      anomalies: [
        {
          rule: 'clicks_drop',
          severity: 'critical',
          data: { current: 10, previous: 100, percent: 90 },
        },
        {
          rule: 'campaign_roas',
          severity: 'warning',
          data: { name: '<img src=x onerror=alert(1)>', roasPercent: 120, minPercent: 200 },
        },
      ],
    });
    expect(m.text).toContain('digest.severity.critical');
    expect(m.text).toContain('growth.anomaly.clicks_drop');
    expect(m.html).not.toContain('<img src=x');
    expect(m.html).toContain('&lt;img');
    expect(m.preheader).toContain('2');
  });

  it('links to the admin and mentions waiting orders', () => {
    const m = renderDigest({ ...base, anomalies: [] });
    expect(m.html).toContain('href="https://shop.example/admin/growth"');
    expect(m.text).toContain('https://shop.example/admin/growth');
    expect(m.text).toContain('digest.newOrders');
  });
});
