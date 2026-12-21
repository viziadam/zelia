import { describe, expect, it } from 'vitest';
import type { Opportunity } from './opportunities';
import type { Kpi } from './overview';
import {
  isReportDue,
  kpiFacts,
  limitReport,
  pickTodos,
  renderWeeklyMail,
  weekFactLines,
  weekKey,
  type WeekFacts,
  type WeeklyReport,
} from './weekly-report';

const t = (key: string, p?: Record<string, string | number>) =>
  p
    ? `${key}(${Object.entries(p)
        .map(([k, v]) => `${k}=${v}`)
        .join(',')})`
    : key;
const colors = {
  bg: '#fff',
  surface: '#fff',
  text: '#000',
  muted: '#666',
  border: '#ddd',
  accent: '#a00',
};

const facts: WeekFacts = {
  range: { from: '2026-12-14', to: '2026-12-20' },
  kpis: [
    { key: 'clicks', value: 120, previous: 100, deltaPercent: 20 },
    { key: 'impressions', value: 5000, previous: 5200, deltaPercent: -4 },
    { key: 'ctr', value: 240, previous: 192, deltaPercent: 25 },
    { key: 'position', value: 820, previous: 910, deltaPercent: -10 },
  ],
  applied: [
    { type: 'meta_rewrite', count: 3 },
    { type: 'category_text', count: 1 },
  ],
  outcomes: { improved: 2, neutral: 1, worsened: 0 },
  pending: 5,
  learned: 1,
};

const opp = (key: string, score: number, url: string | null = `/p/${key}`): Opportunity =>
  ({ key, rule: 'ctr_gap', types: [], locale: 'ro', url, score, evidence: {} }) as Opportunity;

describe('weekKey and isReportDue', () => {
  it('names the Monday of the week', () => {
    expect(weekKey('2026-12-21')).toBe('2026-12-21'); // a Monday
    expect(weekKey('2026-12-27')).toBe('2026-12-21'); // the Sunday after it
    expect(weekKey('2026-12-28')).toBe('2026-12-28');
    expect(weekKey('2027-01-01')).toBe('2026-12-28'); // across the year end
  });
  it('is due once a week, from 08:00', () => {
    expect(isReportDue('2026-12-21', 7, null)).toBe(false);
    expect(isReportDue('2026-12-21', 8, null)).toBe(true);
    expect(isReportDue('2026-12-21', 9, '2026-12-14')).toBe(true);
    expect(isReportDue('2026-12-23', 9, '2026-12-21')).toBe(false);
    // the worker was down on Monday: it catches up later in the week
    expect(isReportDue('2026-12-24', 9, '2026-12-14')).toBe(true);
  });
});

describe('facts', () => {
  it('keeps the four report numbers, with gaps for an unknown one', () => {
    const kpis = [
      { key: 'clicks', value: 10, previous: 5, deltaPercent: 100, betterWhen: 'up' },
      { key: 'revenue', value: 99, previous: 1, deltaPercent: 9800, betterWhen: 'up' },
    ] as Kpi[];
    expect(kpiFacts(kpis)).toEqual([
      { key: 'clicks', value: 10, previous: 5, deltaPercent: 100 },
      { key: 'impressions', value: null, previous: null, deltaPercent: null },
      { key: 'ctr', value: null, previous: null, deltaPercent: null },
      { key: 'position', value: null, previous: null, deltaPercent: null },
    ]);
  });

  it('gives the model aggregated numbers and nothing that names a page or a product', () => {
    const lines = weekFactLines(facts).join('\n');
    expect(lines).toContain('Organic clicks: 120 (previous week 100, +20%)');
    expect(lines).toContain('Click-through rate: 2.40% (previous week 1.92%, +25%)');
    expect(lines).toContain('Average position (lower is better): 8.2 (previous week 9.1, -10%)');
    expect(lines).toContain('meta_rewrite x3, category_text x1');
    expect(lines).toContain('improved 2, neutral 1, worsened 0');
    expect(lines).not.toMatch(/\/p\/|http/);
  });

  it('says "none" when nothing was applied', () => {
    expect(weekFactLines({ ...facts, applied: [] }).join('\n')).toContain(
      'applied this week: none',
    );
  });
});

describe('pickTodos', () => {
  it('takes the five biggest opportunities', () => {
    const list = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((k, i) => opp(k, i + 1));
    const todos = pickTodos(list);
    expect(todos).toHaveLength(5);
    expect(todos.map((x) => x.score)).toEqual([7, 6, 5, 4, 3]);
    expect(todos[0]).toEqual({ rule: 'ctr_gap', locale: 'ro', url: '/p/g', score: 7 });
  });
});

describe('limitReport', () => {
  it('keeps at most six sentences', () => {
    const text = Array.from({ length: 9 }, (_, i) => `Mondat ${i + 1}.`).join(' ');
    expect(limitReport(text).match(/Mondat/g)).toHaveLength(6);
    expect(limitReport('Egy mondat.')).toBe('Egy mondat.');
  });
});

describe('renderWeeklyMail', () => {
  const report: WeeklyReport = {
    week: '2026-12-21',
    generatedAt: '2026-12-21T07:00:00.000Z',
    narrative: 'A kattintások nőttek <b>.',
    facts,
    todos: pickTodos([opp('x', 40), opp('y', 12)]),
  };
  const mail = (r: WeeklyReport) =>
    renderWeeklyMail({
      brand: 'Shop',
      report: r,
      reportUrl: 'https://shop.test/admin/growth/seo-report',
      opportunitiesUrl: 'https://shop.test/admin/growth/opportunities',
      settingsUrl: 'https://shop.test/admin/growth/digest',
      t,
      colors,
    });

  it('has the summary, the numbers, what was applied, the results and the to-dos with links', () => {
    const m = mail(report);
    expect(m.subject).toBe('weekly.subject(brand=Shop,week=2026-12-21)');
    expect(m.text).toContain('A kattintások nőttek <b>.');
    expect(m.text).toContain('growth.kpi.clicks: 120 (+20%)');
    expect(m.text).toContain('weekly.type.meta_rewrite ×3');
    expect(m.text).toContain('weekly.outcomes(improved=2,neutral=1,worsened=0)');
    expect(m.text).toContain('1. weekly.todo(rule=opp.rule.ctr_gap,url=/p/x,score=40)');
    expect(m.html).toContain('href="https://shop.test/admin/growth/opportunities"');
    expect(m.html).toContain('href="https://shop.test/admin/growth/seo-report"');
  });

  it('escapes what the model wrote', () => {
    const m = mail(report);
    expect(m.html).toContain('A kattintások nőttek &lt;b&gt;.');
    expect(m.html).not.toContain('<b>.');
  });

  it('works without a summary and without anything to do', () => {
    const m = mail({ ...report, narrative: null, todos: [], facts: { ...facts, applied: [] } });
    expect(m.preheader).toBe('weekly.preheaderNumbers');
    expect(m.text).toContain('weekly.todoNone');
    expect(m.text).toContain('weekly.appliedNone');
  });
});
