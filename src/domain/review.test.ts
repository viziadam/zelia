import { describe, expect, it } from 'vitest';
import {
  canModerate,
  isReviewRequestDue,
  publicAuthorName,
  ratingSummary,
  reviewConfigFrom,
  validateReview,
  validateReviewSettings,
} from './review';

const ok = { rating: 5, title: 'Great', body: 'Very sturdy and nice.', authorName: 'Lia Pop' };

describe('validateReview', () => {
  it('accepts a complete review and trims it', () => {
    const r = validateReview({ ...ok, title: '  Great   bag ', authorName: ' Lia  Pop ' });
    expect(r.data).toEqual({ rating: 5, title: 'Great bag', body: ok.body, authorName: 'Lia Pop' });
  });
  it('the title is optional', () => {
    expect(validateReview({ ...ok, title: '' }).data?.title).toBeNull();
  });
  it('rejects a rating outside 1–5 or not a whole number', () => {
    for (const rating of [0, 6, 3.5, 'x', null, undefined])
      expect(validateReview({ ...ok, rating }).errors.rating).toBe('invalid');
    expect(validateReview({ ...ok, rating: '4' }).data?.rating).toBe(4);
  });
  it('checks the lengths of body, title and name', () => {
    expect(validateReview({ ...ok, body: '' }).errors.body).toBe('required');
    expect(validateReview({ ...ok, body: 'short' }).errors.body).toBe('too_short');
    expect(validateReview({ ...ok, body: 'x'.repeat(2001) }).errors.body).toBe('too_long');
    expect(validateReview({ ...ok, title: 'x'.repeat(81) }).errors.title).toBe('too_long');
    expect(validateReview({ ...ok, authorName: '' }).errors.authorName).toBe('required');
    expect(validateReview({ ...ok, authorName: 'L' }).errors.authorName).toBe('too_short');
    expect(validateReview({ ...ok, authorName: 'x'.repeat(41) }).errors.authorName).toBe(
      'too_long',
    );
  });
  it('keeps line breaks in the body', () => {
    expect(validateReview({ ...ok, body: 'Line one\r\n\r\nLine two' }).data?.body).toBe(
      'Line one\n\nLine two',
    );
  });
});

describe('publicAuthorName', () => {
  it('shows the first name and an initial', () => {
    expect(publicAuthorName('Lia Pop')).toBe('Lia P.');
    expect(publicAuthorName('Ana Maria ionescu')).toBe('Ana Maria I.');
    expect(publicAuthorName('Lia')).toBe('Lia');
    expect(publicAuthorName('  ')).toBe('');
  });
});

describe('ratingSummary', () => {
  it('averages to one decimal and counts per star', () => {
    expect(ratingSummary([5, 4, 4])).toEqual({
      count: 3,
      average: 4.3,
      distribution: [0, 0, 0, 2, 1],
    });
    expect(ratingSummary([])).toEqual({ count: 0, average: 0, distribution: [0, 0, 0, 0, 0] });
  });
  it('ignores impossible values', () => {
    expect(ratingSummary([5, 9, 0, 2.5]).count).toBe(1);
  });
});

describe('isReviewRequestDue', () => {
  const now = new Date('2026-12-11T12:00:00Z');
  const daysAgo = (d: number) => new Date(now.getTime() - d * 24 * 3600_000);
  const base = { delayDays: 7, now, requestedAt: null };
  it('waits for the delay and gives up after 60 days', () => {
    expect(isReviewRequestDue({ ...base, deliveredAt: daysAgo(6) })).toBe(false);
    expect(isReviewRequestDue({ ...base, deliveredAt: daysAgo(7) })).toBe(true);
    expect(isReviewRequestDue({ ...base, deliveredAt: daysAgo(61) })).toBe(false);
  });
  it('asks once, never when undelivered or switched off', () => {
    expect(isReviewRequestDue({ ...base, deliveredAt: daysAgo(10), requestedAt: daysAgo(1) })).toBe(
      false,
    );
    expect(isReviewRequestDue({ ...base, deliveredAt: null })).toBe(false);
    expect(isReviewRequestDue({ ...base, delayDays: 0, deliveredAt: daysAgo(10) })).toBe(false);
  });
});

describe('settings and moderation', () => {
  it('falls back to defaults and validates the form', () => {
    expect(reviewConfigFrom({})).toEqual({ requestDelayDays: 7, bonusPoints: 0 });
    expect(reviewConfigFrom({ 'reviews.bonusPoints': 25 }).bonusPoints).toBe(25);
    expect(reviewConfigFrom({ 'reviews.requestDelayDays': -1 }).requestDelayDays).toBe(7);
    expect(validateReviewSettings({ requestDelayDays: '3', bonusPoints: '20' }).data).toEqual({
      requestDelayDays: 3,
      bonusPoints: 20,
    });
    const bad = validateReviewSettings({ requestDelayDays: '61', bonusPoints: 'x' });
    expect(bad.errors).toEqual({ requestDelayDays: 'out_of_range', bonusPoints: 'invalid' });
  });
  it('a decision is made, never put back to pending', () => {
    expect(canModerate('PENDING', 'APPROVED')).toBe(true);
    expect(canModerate('APPROVED', 'REJECTED')).toBe(true);
    expect(canModerate('APPROVED', 'APPROVED')).toBe(false);
    expect(canModerate('APPROVED', 'PENDING')).toBe(false);
  });
});
