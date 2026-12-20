import { describe, expect, it } from 'vitest';
import { renderBudgetAlert } from './ai-budget-email';

const colors = {
  bg: '#fff',
  surface: '#fff',
  text: '#000',
  muted: '#666',
  border: '#ccc',
  accent: '#c00',
};
const t = (key: string, p?: Record<string, string | number>) =>
  `${key}${p ? ` ${JSON.stringify(p)}` : ''}`;

describe('renderBudgetAlert', () => {
  it('builds the warning from catalogue keys, with the figures and the link', () => {
    const m = renderBudgetAlert({
      brand: 'Shop',
      level: 'warn',
      spentUsd: '16.40',
      budgetUsd: '20',
      percent: 82,
      url: 'https://shop.test/admin/growth/ai',
      t,
      colors,
    });
    expect(m.subject).toContain('ai.alert.warn.subject');
    expect(m.subject).toContain('"percent":82');
    expect(m.text).toContain('https://shop.test/admin/growth/ai');
    expect(m.html).toContain('ai.alert.warn.advice');
  });
  it('uses the stop wording for the exhausted level and escapes the link', () => {
    const m = renderBudgetAlert({
      brand: 'Shop',
      level: 'exhausted',
      spentUsd: '20.00',
      budgetUsd: '20',
      percent: 100,
      url: 'https://shop.test/a?x=1&y="2"',
      t,
      colors,
    });
    expect(m.subject).toContain('ai.alert.exhausted.subject');
    expect(m.html).toContain('x=1&amp;y=&quot;2&quot;');
  });
});
