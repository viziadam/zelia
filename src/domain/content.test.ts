import { describe, expect, it } from 'vitest';
import {
  EMAIL_TEMPLATE_KINDS,
  MESSAGE_VALUE_MAX,
  applyOverrides,
  emailTemplateKeys,
  flattenMessages,
  isEditableMessage,
  placeholdersOf,
  validateMessageValue,
  validatePageInput,
} from './content';

describe('flattenMessages', () => {
  it('turns nested catalogues into dotted keys and keeps only strings', () => {
    expect(flattenMessages({ a: { b: 'x', c: { d: 'y' } }, e: 'z', n: 3 })).toEqual({
      'a.b': 'x',
      'a.c.d': 'y',
      e: 'z',
    });
  });
});

describe('placeholdersOf', () => {
  it('lists the distinct variable names, including ICU arguments', () => {
    expect(placeholdersOf('Hi {name}, order {number} for {name}')).toEqual(['name', 'number']);
    expect(placeholdersOf('{count, plural, one {# item} other {# items}}')).toEqual(['count']);
    expect(placeholdersOf('plain')).toEqual([]);
  });
});

describe('isEditableMessage', () => {
  it('rejects ICU plural/select and rich-text tag messages', () => {
    expect(isEditableMessage('Hello {name}')).toBe(true);
    expect(isEditableMessage('{count, plural, one {# a} other {# b}}')).toBe(false);
    expect(isEditableMessage('I accept the <link>terms</link>')).toBe(false);
  });
});

describe('validateMessageValue', () => {
  const base = 'Order {number} for {name}';
  it('accepts text that only uses the base variables', () => {
    expect(validateMessageValue(base, 'Rendelés {number}')).toBe('ok');
    expect(validateMessageValue(base, 'Nincs változó')).toBe('ok');
  });
  it('rejects variables the base does not have, which would fail at render time', () => {
    expect(validateMessageValue(base, 'Rendelés {orderId}')).toBe('placeholders');
  });
  it('rejects unbalanced braces and angle-bracket markup', () => {
    expect(validateMessageValue(base, 'Rendelés {number')).toBe('placeholders');
    expect(validateMessageValue(base, 'Rendelés number}')).toBe('placeholders');
    expect(validateMessageValue(base, '<b>Rendelés</b>')).toBe('markup');
  });
  it('rejects text that is too long and refuses to override ICU messages', () => {
    expect(validateMessageValue(base, 'x'.repeat(MESSAGE_VALUE_MAX + 1))).toBe('tooLong');
    expect(validateMessageValue('{n, plural, one {a} other {b}}', 'x')).toBe('notEditable');
  });
  it('treats an empty value as invalid (reset by submitting the default)', () => {
    expect(validateMessageValue(base, '   ')).toBe('empty');
  });
});

describe('applyOverrides', () => {
  const base = { a: { b: 'one', c: 'two' }, d: 'three' };
  it('replaces only existing string leaves and leaves the base untouched', () => {
    const out = applyOverrides(base, { 'a.b': 'ONE', d: 'THREE', 'a.zzz': 'x', 'q.r': 'y' });
    expect(out).toEqual({ a: { b: 'ONE', c: 'two' }, d: 'THREE' });
    expect(base).toEqual({ a: { b: 'one', c: 'two' }, d: 'three' });
  });
  it('returns the same object when there is nothing to apply', () => {
    expect(applyOverrides(base, {})).toBe(base);
  });
});

describe('emailTemplateKeys', () => {
  const all = [
    'subject.order_confirmation',
    'preheader.order_confirmation',
    'subject.order_shipped',
    'confirmation.intro',
    'shipped.intro',
    'greeting',
    'greetingAnonymous',
    'labels.total',
    'footer',
    'footerAccount',
    'password_reset.intro',
    'subject.password_reset',
  ];
  it('groups subject, preheader, the template body and its footer', () => {
    expect(emailTemplateKeys('order_confirmation', all)).toEqual([
      'subject.order_confirmation',
      'preheader.order_confirmation',
      'confirmation.intro',
      'greeting',
      'greetingAnonymous',
      'labels.total',
      'footer',
    ]);
    expect(emailTemplateKeys('password_reset', all)).toEqual([
      'subject.password_reset',
      'password_reset.intro',
      'greeting',
      'greetingAnonymous',
      'footerAccount',
    ]);
  });
  it('knows the eight e-mails', () => {
    expect(EMAIL_TEMPLATE_KINDS).toHaveLength(8);
  });
});

describe('validatePageInput', () => {
  it('needs a title and a body and trims the optional SEO fields', () => {
    expect(
      validatePageInput({ title: ' Terms ', body: '<p>x</p>', seoTitle: ' ', seoDescription: 'd' }),
    ).toEqual({
      ok: true,
      value: { title: 'Terms', body: '<p>x</p>', seoTitle: null, seoDescription: 'd' },
    });
    expect(
      validatePageInput({ title: '', body: '<p>x</p>', seoTitle: '', seoDescription: '' }),
    ).toEqual({
      ok: false,
      errors: { title: 'required' },
    });
    expect(validatePageInput({ title: 'T', body: ' ', seoTitle: '', seoDescription: '' })).toEqual({
      ok: false,
      errors: { body: 'required' },
    });
  });
  it('strips unsafe HTML on the way in', () => {
    const r = validatePageInput({
      title: 'T',
      body: '<p onclick="x()">a</p><script>alert(1)</script>',
      seoTitle: '',
      seoDescription: '',
    });
    expect(r).toMatchObject({ ok: true, value: { body: '<p>a</p>' } });
  });
  it('limits the lengths', () => {
    expect(
      validatePageInput({ title: 'x'.repeat(201), body: 'b', seoTitle: '', seoDescription: '' }),
    ).toMatchObject({ ok: false, errors: { title: 'tooLong' } });
    expect(
      validatePageInput({ title: 'T', body: 'b', seoTitle: 'x'.repeat(121), seoDescription: '' }),
    ).toMatchObject({ ok: false, errors: { seoTitle: 'tooLong' } });
  });
});
