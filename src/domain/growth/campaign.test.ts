import { describe, expect, it } from 'vitest';
import {
  canMoveCampaign,
  nextCampaignStatuses,
  utmCampaignSlug,
  validateCampaignForm,
  type CampaignForm,
} from './campaign';

const form: CampaignForm = {
  name: ' Black Friday 2026 – Genți de voiaj! ',
  goal: 'sales',
  startAt: '2026-11-20',
  endAt: '2026-11-30',
  channels: ['email', 'social_fb', 'email', 'nope'],
  budget: '1.500,50',
  segmentId: 'seg1',
  couponId: '',
  promotionId: '',
};

describe('utmCampaignSlug', () => {
  it('is lower case, accent-free, dashed and carries the start month', () => {
    expect(utmCampaignSlug('Black Friday 2026 – Genți de voiaj!', '2026-11-20')).toBe(
      'black-friday-2026-genti-de-voiaj-2026-11',
    );
    expect(utmCampaignSlug('Mărțișor', '2027-02-25')).toBe('martisor-2027-02');
    expect(utmCampaignSlug('!!!', '2026-05-01')).toBe('campaign-2026-05');
  });
});

describe('validateCampaignForm', () => {
  it('accepts a good form: money in bani, unique known channels, UTM name', () => {
    const v = validateCampaignForm({ ...form, budget: '1500,50' });
    expect(v.errors).toEqual({});
    expect(v.data).toMatchObject({
      name: 'Black Friday 2026 – Genți de voiaj!',
      goal: 'sales',
      channels: ['email', 'social_fb'],
      budgetBani: 150050,
      segmentId: 'seg1',
      couponId: null,
      promotionId: null,
      utmCampaign: 'black-friday-2026-genti-de-voiaj-2026-11',
    });
  });
  it('allows no budget', () => {
    expect(validateCampaignForm({ ...form, budget: '' }).data!.budgetBani).toBeNull();
  });
  it('refuses a missing name, goal, channel, bad dates and a bad budget', () => {
    const v = validateCampaignForm({
      ...form,
      name: ' ',
      goal: 'x',
      channels: [],
      startAt: '2026-02-30',
      endAt: 'no',
      budget: '12.345',
    });
    expect(v.data).toBeNull();
    expect(v.errors).toEqual({
      name: 'required',
      goal: 'invalid',
      startAt: 'invalid',
      endAt: 'invalid',
      channels: 'required',
      budget: 'invalid',
    });
    expect(validateCampaignForm({ ...form, budget: '', endAt: '2026-11-19' }).errors.endAt).toBe(
      'end_before_start',
    );
  });
});

describe('campaign status', () => {
  it('moves draft -> planned -> running -> done, and can be cancelled before it is done', () => {
    expect(canMoveCampaign('draft', 'planned')).toBe(true);
    expect(canMoveCampaign('planned', 'running')).toBe(true);
    expect(canMoveCampaign('running', 'done')).toBe(true);
    expect(canMoveCampaign('running', 'cancelled')).toBe(true);
    expect(canMoveCampaign('draft', 'running')).toBe(false);
    expect(nextCampaignStatuses('done')).toEqual([]);
    expect(canMoveCampaign('cancelled', 'draft')).toBe(true);
  });
});
