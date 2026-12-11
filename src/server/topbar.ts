import { activeTopbarTexts } from '@/domain/topbar';
import type { AppLocale } from '@/i18n/routing';
import { prisma } from '@/server/db';

/** The admin-managed announcement lines in force now (empty: the layout shows its built-in defaults). */
export async function loadTopbarTexts(locale: AppLocale, now = new Date()): Promise<string[]> {
  const rows = await prisma.topbarMessage.findMany({
    where: { enabled: true },
    include: { translations: true },
  });
  return activeTopbarTexts(
    rows.map((r) => ({
      position: r.position,
      enabled: r.enabled,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      texts: Object.fromEntries(r.translations.map((t) => [t.locale, t.text])),
    })),
    locale,
    now,
  );
}
