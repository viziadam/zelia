import { describe, expect, it } from 'vitest';
import {
  ABANDONED_GAP_MS,
  createRecordingProvider,
  isAbandonedCartDue,
  newsletterConfigFrom,
  nextSubscriptionStep,
  subscriberCsvRows,
  validateNewsletterForm,
} from './newsletter';

const now = new Date('2026-12-11T12:00:00Z');
const ago = (h: number) => new Date(now.getTime() - h * 3600_000);

describe('subscription step', () => {
  it('sends for a new address and after an unsubscribe', () => {
    expect(nextSubscriptionStep(null, now)).toBe('send');
    expect(nextSubscriptionStep({ status: 'UNSUBSCRIBED', requestedAt: now }, now)).toBe('send');
  });
  it('stays silent for an active subscriber', () => {
    expect(nextSubscriptionStep({ status: 'ACTIVE', requestedAt: ago(100) }, now)).toBe('skip');
  });
  it('throttles repeated requests for a pending address', () => {
    const recent = new Date(now.getTime() - 60_000);
    expect(nextSubscriptionStep({ status: 'PENDING', requestedAt: recent }, now)).toBe('skip');
    expect(nextSubscriptionStep({ status: 'PENDING', requestedAt: ago(1) }, now)).toBe('send');
  });
});

describe('abandoned cart timing', () => {
  const base = { delayHours: 24, now, lastSentAt: null, itemCount: 2 };
  it('waits for the delay and gives up after a week', () => {
    expect(isAbandonedCartDue({ ...base, updatedAt: ago(23) })).toBe(false);
    expect(isAbandonedCartDue({ ...base, updatedAt: ago(25) })).toBe(true);
    expect(isAbandonedCartDue({ ...base, updatedAt: ago(24 * 8) })).toBe(false);
  });
  it('is off at 0 hours and never fires for an empty cart', () => {
    expect(isAbandonedCartDue({ ...base, delayHours: 0, updatedAt: ago(30) })).toBe(false);
    expect(isAbandonedCartDue({ ...base, itemCount: 0, updatedAt: ago(30) })).toBe(false);
  });
  it('reminds once per cart state', () => {
    const updatedAt = ago(30);
    expect(isAbandonedCartDue({ ...base, updatedAt, lastSentAt: ago(5) })).toBe(false);
  });
  it('reminds again only after a change and the gap', () => {
    const lastSentAt = new Date(now.getTime() - ABANDONED_GAP_MS - 3600_000); // a bit over 3 days ago
    // cart untouched since the reminder
    expect(
      isAbandonedCartDue({ ...base, updatedAt: new Date(lastSentAt.getTime() - 1000), lastSentAt }),
    ).toBe(false);
    // cart changed after the reminder, idle again for 30 hours
    expect(isAbandonedCartDue({ ...base, updatedAt: ago(30), lastSentAt })).toBe(true);
    // changed after the reminder but the last reminder is too recent
    const recent = ago(40);
    expect(isAbandonedCartDue({ ...base, updatedAt: ago(30), lastSentAt: recent })).toBe(false);
  });
});

describe('settings', () => {
  it('falls back to 24 hours and validates the form', () => {
    expect(newsletterConfigFrom({}).abandonedCartHours).toBe(24);
    expect(newsletterConfigFrom({ 'newsletter.abandonedCartHours': 0 }).abandonedCartHours).toBe(0);
    expect(newsletterConfigFrom({ 'newsletter.abandonedCartHours': -3 }).abandonedCartHours).toBe(
      24,
    );
    expect(validateNewsletterForm({ abandonedCartHours: '48' }).data).toEqual({
      abandonedCartHours: 48,
    });
    expect(validateNewsletterForm({ abandonedCartHours: 'x' }).errors.abandonedCartHours).toBe(
      'invalid',
    );
    expect(validateNewsletterForm({ abandonedCartHours: '999' }).errors.abandonedCartHours).toBe(
      'out_of_range',
    );
  });
});

describe('export and provider', () => {
  it('lists every subscriber with ISO dates', () => {
    const rows = subscriberCsvRows([
      {
        email: 'a@example.test',
        status: 'ACTIVE',
        locale: 'ro',
        source: 'footer',
        consentAt: now,
        confirmedAt: now,
        unsubscribedAt: null,
      },
    ]);
    expect(rows[0]![0]).toBe('email');
    expect(rows[1]).toEqual([
      'a@example.test',
      'ACTIVE',
      'ro',
      'footer',
      now.toISOString(),
      now.toISOString(),
      '',
    ]);
  });
  it('the recording provider mirrors adds and removals', async () => {
    const p = createRecordingProvider();
    await p.upsert({ email: 'a@example.test', locale: 'ro' });
    expect(p.active.has('a@example.test')).toBe(true);
    await p.remove('a@example.test');
    expect(p.active.size).toBe(0);
  });
});
