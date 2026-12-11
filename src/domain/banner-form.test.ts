import { describe, expect, it } from 'vitest';
import {
  emptyBannerForm,
  emptyTopbarForm,
  validateBannerForm,
  validateTopbarForm,
} from './banner-form';

const TZ = 'Europe/Bucharest';

describe('validateBannerForm', () => {
  const ok = () => ({
    ...emptyBannerForm(),
    linkTo: 'category:bags',
    title: { ro: 'Genți', hu: 'Táskák', en: '' },
    ctaLabel: { ro: 'Vezi', hu: '', en: '' },
  });
  it('keeps the filled languages only and nulls the empty optional parts', () => {
    const r = validateBannerForm(ok(), TZ);
    expect(r.errors).toEqual({});
    expect(r.data?.linkTo).toBe('category:bags');
    expect(Object.keys(r.data!.translations)).toEqual(['ro', 'hu']);
    expect(r.data?.translations.ro).toEqual({
      eyebrow: null,
      title: 'Genți',
      text: null,
      ctaLabel: 'Vezi',
      imageAlt: null,
    });
  });
  it('needs a Romanian title, a valid link and an ordered schedule', () => {
    const r = validateBannerForm(
      {
        ...ok(),
        title: { ro: '', hu: '', en: '' },
        linkTo: 'javascript:alert(1)',
        startsAt: '2030-01-02T00:00',
        endsAt: '2030-01-01T00:00',
      },
      TZ,
    );
    expect(r.data).toBeNull();
    expect(r.errors).toEqual({
      linkTo: 'invalid',
      'title.ro': 'required',
      endsAt: 'end_before_start',
    });
  });
  it('a Hungarian CTA without a Hungarian title is an error', () => {
    const r = validateBannerForm(
      { ...ok(), title: { ro: 'A', hu: '', en: '' }, ctaLabel: { ro: '', hu: 'Nézd', en: '' } },
      TZ,
    );
    expect(r.errors['title.hu']).toBe('required');
  });
  it('limits the length of every text', () => {
    const r = validateBannerForm({ ...ok(), text: { ro: 'x'.repeat(241), hu: '', en: '' } }, TZ);
    expect(r.errors['text.ro']).toBe('too_long');
  });
});

describe('validateTopbarForm', () => {
  it('needs the Romanian line and bounds the length', () => {
    expect(validateTopbarForm(emptyTopbarForm(), TZ).errors).toEqual({ 'text.ro': 'required' });
    expect(
      validateTopbarForm(
        { ...emptyTopbarForm(), text: { ro: 'x'.repeat(141), hu: '', en: '' } },
        TZ,
      ).errors['text.ro'],
    ).toBe('too_long');
  });
  it('builds the data with the schedule in UTC', () => {
    const r = validateTopbarForm(
      {
        text: { ro: 'Transport gratuit', hu: 'Ingyenes szállítás', en: '' },
        enabled: true,
        startsAt: '2030-03-04T10:00',
        endsAt: '',
      },
      TZ,
    );
    expect(r.data).toEqual({
      texts: { ro: 'Transport gratuit', hu: 'Ingyenes szállítás' },
      enabled: true,
      startsAt: new Date('2030-03-04T08:00:00Z'),
      endsAt: null,
    });
  });
});
