/** Announcement bar messages (SPEC 5.7): scheduled lines, Romanian as the language fallback. */
export type TopbarMessageLike = {
  position: number;
  enabled: boolean;
  startsAt: Date | null;
  endsAt: Date | null;
  texts: Partial<Record<'ro' | 'hu' | 'en', string>>;
};

/** The texts to show now, in position order; messages without any usable text are skipped. */
export function activeTopbarTexts(
  messages: readonly TopbarMessageLike[],
  locale: 'ro' | 'hu' | 'en',
  now: Date,
): string[] {
  return messages
    .filter(
      (m) =>
        m.enabled &&
        (!m.startsAt || m.startsAt.getTime() <= now.getTime()) &&
        (!m.endsAt || m.endsAt.getTime() > now.getTime()),
    )
    .map((m, i) => ({ m, i }))
    .sort((a, b) => a.m.position - b.m.position || a.i - b.i)
    .map(({ m }) => (m.texts[locale] || m.texts.ro || '').trim())
    .filter(Boolean);
}
