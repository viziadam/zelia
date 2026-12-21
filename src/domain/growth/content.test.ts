import { describe, expect, it } from 'vitest';
import {
  addComment,
  approvalRisk,
  bulkApprovable,
  canMoveContent,
  canReschedule,
  checkPublishDay,
  guideBodyErrors,
  isContentEditable,
  isDue,
  parseGuideBody,
  pushVersion,
  type ContentVersion,
  type GuideBody,
} from './content';

const body = (over: Partial<GuideBody> = {}): GuideBody => ({
  title: 'Cum alegi un bagaj de cabină',
  excerpt: 'Pe scurt.',
  body: '<p>Text.</p>',
  seoTitle: '',
  seoDescription: '',
  ...over,
});
const v = (b: GuideBody, kind: ContentVersion['kind'] = 'edit'): ContentVersion => ({
  at: '2027-01-01T10:00:00Z',
  by: 'a1',
  kind,
  body: b,
});

describe('status machine', () => {
  it('goes idea → draft → approved → scheduled → published', () => {
    expect(canMoveContent('idea', 'draft')).toBe(true);
    expect(canMoveContent('draft', 'approved')).toBe(true);
    expect(canMoveContent('approved', 'scheduled')).toBe(true);
    expect(canMoveContent('scheduled', 'published')).toBe(true);
  });
  it('does not skip steps or reopen what is out', () => {
    expect(canMoveContent('idea', 'approved')).toBe(false);
    expect(canMoveContent('draft', 'scheduled')).toBe(false);
    expect(canMoveContent('published', 'draft')).toBe(false);
    expect(canMoveContent('rejected', 'approved')).toBe(false);
    expect(canMoveContent('rejected', 'idea')).toBe(true);
  });
  it('only ideas and drafts are editable', () => {
    expect(isContentEditable('draft')).toBe(true);
    expect(isContentEditable('idea')).toBe(true);
    expect(isContentEditable('approved')).toBe(false);
    expect(isContentEditable('scheduled')).toBe(false);
  });
});

describe('approval risk and bulk approval', () => {
  it('a guide is low risk (it is only filed unpublished); mail, posts and ads are high', () => {
    expect(approvalRisk('guide')).toBe('low');
    for (const c of ['email', 'social_fb', 'social_ig', 'ads_google', 'ads_meta'])
      expect(approvalRisk(c)).toBe('high');
  });
  it('bulk approves only clean low-risk drafts', () => {
    expect(bulkApprovable({ status: 'draft', channel: 'guide', issues: [] })).toBe(true);
    expect(bulkApprovable({ status: 'draft', channel: 'guide', issues: ['x'] })).toBe(false);
    expect(bulkApprovable({ status: 'idea', channel: 'guide', issues: [] })).toBe(false);
    expect(bulkApprovable({ status: 'approved', channel: 'guide', issues: [] })).toBe(false);
    expect(bulkApprovable({ status: 'draft', channel: 'email', issues: [] })).toBe(false);
    expect(bulkApprovable({ status: 'draft', channel: 'social_ig', issues: [] })).toBe(false);
  });
});

describe('guide body', () => {
  it('reads stored JSON leniently', () => {
    expect(parseGuideBody(null)).toEqual({
      title: '',
      excerpt: '',
      body: '',
      seoTitle: '',
      seoDescription: '',
    });
    expect(parseGuideBody({ title: 'T', body: 5 }).body).toBe('');
  });
  it('uses the Guides module limits', () => {
    expect(guideBodyErrors(body(), 'ro')).toEqual({});
    expect(guideBodyErrors(body({ title: '' }), 'ro')).toMatchObject({ title: 'required' });
    expect(guideBodyErrors(body({ body: '' }), 'ro')).toMatchObject({ body: 'required' });
    expect(guideBodyErrors(body({ excerpt: 'x'.repeat(401) }), 'ro')).toMatchObject({
      excerpt: 'too_long',
    });
    expect(guideBodyErrors(body({ seoDescription: 'x'.repeat(321) }), 'hu')).toMatchObject({
      seoDescription: 'too_long',
    });
    expect(guideBodyErrors(body(), 'de')).toEqual({ locale: 'invalid' });
  });
});

describe('versions', () => {
  it('appends, skips an unchanged body and keeps the newest 20', () => {
    let vs: ContentVersion[] = [];
    vs = pushVersion(vs, v(body(), 'ai'));
    vs = pushVersion(vs, v(body()));
    expect(vs).toHaveLength(1);
    for (let i = 0; i < 25; i++) vs = pushVersion(vs, v(body({ title: `T${i}` })));
    expect(vs).toHaveLength(20);
    expect(vs.at(-1)!.body.title).toBe('T24');
  });
});

describe('comments', () => {
  const c = { at: 'x', by: 'a', name: 'Anna', text: ' Szép. ' };
  it('trims and stores', () => {
    const r = addComment([], c);
    expect(r).toMatchObject({ ok: true, comments: [{ text: 'Szép.' }] });
  });
  it('refuses empty and over-long comments', () => {
    expect(addComment([], { ...c, text: '  ' })).toEqual({ ok: false, error: 'required' });
    expect(addComment([], { ...c, text: 'x'.repeat(1001) })).toEqual({
      ok: false,
      error: 'too_long',
    });
  });
});

describe('publication day', () => {
  it('accepts today up to 180 days ahead', () => {
    expect(checkPublishDay('2027-01-10', '2027-01-10')).toBe('ok');
    expect(checkPublishDay('2027-07-09', '2027-01-10')).toBe('ok');
    expect(checkPublishDay('2027-07-10', '2027-01-10')).toBe('too_far');
  });
  it('refuses the past and nonsense', () => {
    expect(checkPublishDay('2027-01-09', '2027-01-10')).toBe('past');
    expect(checkPublishDay('2027-02-30', '2027-01-10')).toBe('invalid');
    expect(checkPublishDay('soon', '2027-01-10')).toBe('invalid');
  });
  it('goes live on the day, never before, and only when scheduled', () => {
    expect(isDue({ status: 'scheduled', plannedOn: '2027-01-10' }, '2027-01-10')).toBe(true);
    expect(isDue({ status: 'scheduled', plannedOn: '2027-01-11' }, '2027-01-10')).toBe(false);
    expect(isDue({ status: 'approved', plannedOn: '2027-01-01' }, '2027-01-10')).toBe(false);
    expect(isDue({ status: 'scheduled', plannedOn: null }, '2027-01-10')).toBe(false);
  });
  it('published and rejected items cannot be dragged', () => {
    expect(canReschedule('draft')).toBe(true);
    expect(canReschedule('scheduled')).toBe(true);
    expect(canReschedule('published')).toBe(false);
    expect(canReschedule('rejected')).toBe(false);
  });
});
