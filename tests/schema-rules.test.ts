import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const schema = readFileSync(new URL('../prisma/schema.prisma', import.meta.url), 'utf8');
const models = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)].map((m) => ({
  name: m[1]!,
  body: m[2]!,
}));
const fields = models.flatMap((m) =>
  m.body
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('//') && !l.startsWith('@@'))
    .map((l) => {
      const [name, type] = l.split(/\s+/);
      return { model: m.name, name: name!, type: (type ?? '').replace('?', '').replace('[]', '') };
    }),
);

describe('schema rules (AGENTS.md: mandatory rules)', () => {
  it('stores money as integers (bani / HUF), never float or decimal', () => {
    const money = fields.filter((f) => /(Bani|Huf)$/.test(f.name));
    expect(money.length).toBeGreaterThan(20);
    for (const f of money) expect(f.type, `${f.model}.${f.name}`).toBe('Int');
    const floats = fields.filter(
      (f) => ['Float', 'Decimal'].includes(f.type) && /price|total|amount|fee|cost/i.test(f.name),
    );
    expect(floats).toEqual([]);
  });

  it('has no company / VAT-id (B2B) fields on orders, customers or addresses', () => {
    const forbidden = /company|companyName|cui|cif|vatId|taxId|persoanaJuridica/i;
    const offenders = fields.filter(
      (f) => ['Order', 'Customer', 'Address'].includes(f.model) && forbidden.test(f.name),
    );
    expect(offenders).toEqual([]);
  });

  it('keeps translatable content in *Translation tables', () => {
    for (const name of [
      'Product',
      'Category',
      'Attribute',
      'AttributeOption',
      'Page',
      'EmailTemplate',
      'HomepageBlock',
    ]) {
      expect(
        models.some((m) => m.name === `${name}Translation`),
        `${name}Translation`,
      ).toBe(true);
    }
    // Customer and Order carry a locale
    expect(fields.some((f) => f.model === 'Customer' && f.name === 'locale')).toBe(true);
    expect(fields.some((f) => f.model === 'Order' && f.name === 'locale')).toBe(true);
  });

  it('snapshots VAT mode on the order', () => {
    for (const n of ['vatMode', 'vatRateBps', 'vatNote'])
      expect(
        fields.some((f) => f.model === 'Order' && f.name === n),
        n,
      ).toBe(true);
  });
});
