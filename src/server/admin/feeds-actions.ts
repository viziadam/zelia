'use server';

import { revalidatePath } from 'next/cache';
import { FEED_KINDS, regenerateFeedToken, setFeedEnabled } from '@/server/feeds';
import { requireAdmin } from '@/server/admin-guard';
import type { FeedKind } from '@/domain/feeds';

export async function regenerateFeedTokenAction(): Promise<void> {
  const admin = await requireAdmin({ area: 'marketing' });
  await regenerateFeedToken(admin.id);
  revalidatePath('/admin/feeds');
}

export async function toggleFeedAction(fd: FormData): Promise<void> {
  const admin = await requireAdmin({ area: 'marketing' });
  const kind = FEED_KINDS.find((k) => k === fd.get('kind')) as FeedKind | undefined;
  if (!kind) return;
  await setFeedEnabled(admin.id, kind, fd.get('enabled') === 'true');
  revalidatePath('/admin/feeds');
}
