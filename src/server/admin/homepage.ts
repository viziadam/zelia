import {
  BLOCK_FIELDS,
  LOCALES3,
  emptyBlockForm,
  emptyL3,
  moveInOrder,
  validateBlockForm,
  type BlockErrors,
  type BlockFormInput,
  type Loc,
} from '@/domain/home-block-form';
import {
  emptyBannerForm,
  emptyTopbarForm,
  validateBannerForm,
  validateTopbarForm,
  type BannerFormInput,
  type TopbarFormInput,
} from '@/domain/banner-form';
import { HOME_BLOCK_TYPES, type HomeBlockType } from '@/domain/home-blocks';
import { utcToLocalInput } from '@/domain/promotion-form';
import { SHOP_TIME_ZONE } from '@/lib/shop-settings';
import { writeAudit } from '@/server/audit';
import { prisma } from '@/server/db';
import { MAX_IMAGE_BYTES, deleteUploadByUrl, saveImage, sniffImage } from '@/server/files';

export type Schedule = 'active' | 'scheduled' | 'ended' | 'disabled';

export function scheduleStatus(
  x: { enabled: boolean; startsAt: Date | null; endsAt: Date | null },
  now: Date,
): Schedule {
  if (!x.enabled) return 'disabled';
  if (x.startsAt && x.startsAt.getTime() > now.getTime()) return 'scheduled';
  if (x.endsAt && x.endsAt.getTime() <= now.getTime()) return 'ended';
  return 'active';
}

const rec = (v: unknown): Record<string, unknown> =>
  v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const isType = (t: string): t is HomeBlockType =>
  (HOME_BLOCK_TYPES as readonly string[]).includes(t);
const local = (d: Date | null) => (d ? utcToLocalInput(d, SHOP_TIME_ZONE) : '');

// ---------------------------------------------------------------- blocks

export type BlockRow = {
  id: string;
  type: HomeBlockType;
  position: number;
  summary: string;
  startsAt: Date | null;
  endsAt: Date | null;
  status: Schedule;
  banners: number;
};

export async function listBlocks(now = new Date()): Promise<BlockRow[]> {
  const rows = await prisma.homepageBlock.findMany({
    orderBy: { position: 'asc' },
    include: { translations: true, _count: { select: { banners: true } } },
  });
  return rows.flatMap((b) => {
    if (!isType(b.type)) return [];
    const ro = rec(b.translations.find((t) => t.locale === 'ro')?.content);
    const items = Array.isArray(ro.items) ? ro.items.length : 0;
    return [
      {
        id: b.id,
        type: b.type,
        position: b.position,
        summary: (typeof ro.title === 'string' && ro.title) || (items ? String(items) : ''),
        startsAt: b.startsAt,
        endsAt: b.endsAt,
        status: scheduleStatus(b, now),
        banners: b._count.banners,
      },
    ];
  });
}

export async function getBlock(id: string) {
  const b = await prisma.homepageBlock.findUnique({
    where: { id },
    include: { translations: true },
  });
  if (!b || !isType(b.type)) return null;
  return { type: b.type, form: blockToForm(b.type, b) };
}

function blockToForm(
  type: HomeBlockType,
  b: {
    enabled: boolean;
    startsAt: Date | null;
    endsAt: Date | null;
    config: unknown;
    translations: { locale: string; content: unknown }[];
  },
): BlockFormInput {
  const form = emptyBlockForm(type);
  const content = (l: Loc) => rec(b.translations.find((t) => t.locale === l)?.content);
  const config = rec(b.config);
  form.enabled = b.enabled;
  form.startsAt = local(b.startsAt);
  form.endsAt = local(b.endsAt);
  for (const f of BLOCK_FIELDS[type]) {
    if (f.kind === 'l3') {
      for (const l of LOCALES3) {
        const v = content(l)[f.key];
        form.l3[f.key]![l] = typeof v === 'string' ? v : '';
      }
    } else if (f.kind === 'link' || f.kind === 'int') {
      const v = config[f.key];
      form.config[f.key] = typeof v === 'string' || typeof v === 'number' ? String(v) : '';
    } else if (f.kind === 'datetime') {
      const v = config[f.key];
      form.config[f.key] = typeof v === 'string' ? local(new Date(v)) : '';
    } else if (f.kind === 'categories') {
      form.categories = Array.isArray(config.categoryKeys)
        ? config.categoryKeys.filter((k): k is string => typeof k === 'string')
        : [];
    } else if (f.kind === 'items') {
      const lists = Object.fromEntries(
        LOCALES3.map((l) => [
          l,
          Array.isArray(content(l).items) ? (content(l).items as unknown[]).map(rec) : [],
        ]),
      ) as Record<Loc, Record<string, unknown>[]>;
      const n = lists.ro.length;
      form.items = Array.from({ length: n }, (_, i) => {
        const pick = (l: Loc, k: string) =>
          typeof lists[l][i]?.[k] === 'string' ? (lists[l][i]![k] as string) : '';
        const title = emptyL3();
        const text = emptyL3();
        for (const l of LOCALES3) {
          title[l] = pick(l, 'title');
          text[l] = pick(l, 'text');
        }
        return { icon: pick('ro', 'icon') || 'shield', title, text };
      });
    }
  }
  return form;
}

type SaveResult = { ok: true; id: string } | { ok: false; errors: BlockErrors; code?: string };

export async function saveBlock(
  adminId: string,
  id: string,
  input: BlockFormInput,
): Promise<SaveResult> {
  const block = await prisma.homepageBlock.findUnique({ where: { id } });
  if (!block || !isType(block.type)) return { ok: false, errors: {}, code: 'not_found' };
  const v = validateBlockForm(block.type, input, SHOP_TIME_ZONE);
  if (!v.data) return { ok: false, errors: v.errors };
  const d = v.data;
  const keys = (d.config.categoryKeys as string[] | undefined) ?? [];
  if (keys.length) {
    const found = await prisma.category.count({ where: { key: { in: keys } } });
    if (found !== keys.length) return { ok: false, errors: { categories: 'unknown_category' } };
  }
  await prisma.$transaction(async (tx) => {
    await tx.homepageBlock.update({
      where: { id },
      data: {
        enabled: d.enabled,
        startsAt: d.startsAt,
        endsAt: d.endsAt,
        config: d.config as object,
      },
    });
    await tx.homepageBlockTranslation.deleteMany({ where: { blockId: id } });
    await tx.homepageBlockTranslation.createMany({
      data: LOCALES3.filter((l) => l === 'ro' || Object.keys(d.content[l]).length > 0).map((l) => ({
        blockId: id,
        locale: l,
        content: d.content[l] as object,
      })),
    });
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'homepage.block.update',
    entityType: 'HomepageBlock',
    entityId: id,
    after: { type: block.type, enabled: d.enabled },
  });
  return { ok: true, id };
}

/** A new block starts switched off and empty; the editor fills it in before it goes live. */
export async function createBlock(adminId: string, type: string): Promise<string | null> {
  if (!isType(type)) return null;
  const last = await prisma.homepageBlock.aggregate({ _max: { position: true } });
  const b = await prisma.homepageBlock.create({
    data: {
      type,
      position: (last._max.position ?? 0) + 1,
      enabled: false,
      translations: { create: [{ locale: 'ro', content: {} }] },
    },
  });
  await writeAudit({
    adminUserId: adminId,
    action: 'homepage.block.create',
    entityType: 'HomepageBlock',
    entityId: b.id,
    after: { type },
  });
  return b.id;
}

export async function moveBlock(adminId: string, id: string, dir: 'up' | 'down'): Promise<void> {
  const rows = await prisma.homepageBlock.findMany({
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  const order = moveInOrder(
    rows.map((r) => r.id),
    id,
    dir,
  );
  await prisma.$transaction(
    order.map((blockId, i) =>
      prisma.homepageBlock.update({ where: { id: blockId }, data: { position: i + 1 } }),
    ),
  );
  await writeAudit({
    adminUserId: adminId,
    action: 'homepage.block.move',
    entityType: 'HomepageBlock',
    entityId: id,
    after: { dir },
  });
}

export async function setBlockEnabled(
  adminId: string,
  id: string,
  enabled: boolean,
): Promise<boolean> {
  const r = await prisma.homepageBlock.updateMany({ where: { id }, data: { enabled } });
  if (r.count) {
    await writeAudit({
      adminUserId: adminId,
      action: 'homepage.block.enabled',
      entityType: 'HomepageBlock',
      entityId: id,
      after: { enabled },
    });
  }
  return r.count > 0;
}

export async function deleteBlock(adminId: string, id: string): Promise<boolean> {
  const b = await prisma.homepageBlock.findUnique({
    where: { id },
    include: { banners: { select: { imageUrl: true } } },
  });
  if (!b) return false;
  await prisma.$transaction([
    prisma.banner.deleteMany({ where: { blockId: id } }),
    prisma.homepageBlock.delete({ where: { id } }),
  ]);
  for (const x of b.banners) if (x.imageUrl) await deleteUploadByUrl(x.imageUrl);
  await writeAudit({
    adminUserId: adminId,
    action: 'homepage.block.delete',
    entityType: 'HomepageBlock',
    entityId: id,
    before: { type: b.type },
  });
  return true;
}

// ---------------------------------------------------------------- banners

export type BannerRow = {
  id: string;
  title: string;
  imageUrl: string | null;
  position: number;
  startsAt: Date | null;
  endsAt: Date | null;
  status: Schedule;
};

export async function listBanners(blockId: string, now = new Date()): Promise<BannerRow[]> {
  const rows = await prisma.banner.findMany({
    where: { blockId },
    orderBy: { position: 'asc' },
    include: { translations: true },
  });
  return rows.map((b) => ({
    id: b.id,
    title: b.translations.find((t) => t.locale === 'ro')?.title ?? '—',
    imageUrl: b.imageUrl,
    position: b.position,
    startsAt: b.startsAt,
    endsAt: b.endsAt,
    status: scheduleStatus(b, now),
  }));
}

export async function getBanner(id: string) {
  const b = await prisma.banner.findUnique({ where: { id }, include: { translations: true } });
  if (!b) return null;
  const form: BannerFormInput = {
    ...emptyBannerForm(),
    linkTo: b.linkTo ?? '',
    enabled: b.enabled,
    startsAt: local(b.startsAt),
    endsAt: local(b.endsAt),
  };
  for (const t of b.translations) {
    const l = t.locale as Loc;
    form.eyebrow[l] = t.eyebrow ?? '';
    form.title[l] = t.title;
    form.text[l] = t.text ?? '';
    form.ctaLabel[l] = t.ctaLabel ?? '';
    form.imageAlt[l] = t.imageAlt ?? '';
  }
  return { blockId: b.blockId, imageUrl: b.imageUrl, form };
}

export type BannerImage = { bytes: Uint8Array } | null;

export async function saveBanner(
  adminId: string,
  id: string | null,
  blockId: string,
  input: BannerFormInput,
  image: BannerImage,
  removeImage: boolean,
): Promise<
  { ok: true; id: string } | { ok: false; errors: Record<string, string>; code?: string }
> {
  const v = validateBannerForm(input, SHOP_TIME_ZONE);
  if (!v.data) return { ok: false, errors: v.errors };
  const d = v.data;
  const block = await prisma.homepageBlock.findUnique({
    where: { id: blockId },
    select: { id: true },
  });
  if (!block) return { ok: false, errors: {}, code: 'not_found' };
  const existing = id ? await prisma.banner.findUnique({ where: { id } }) : null;
  if (id && !existing) return { ok: false, errors: {}, code: 'not_found' };

  let url: string | null | undefined;
  if (image) {
    if (image.bytes.length > MAX_IMAGE_BYTES) return { ok: false, errors: { image: 'too_large' } };
    const kind = sniffImage(image.bytes);
    if (!kind) return { ok: false, errors: { image: 'not_image' } };
    url = await saveImage('banners', image.bytes, kind);
  } else if (removeImage) url = null;

  const translations = LOCALES3.flatMap((l) =>
    d.translations[l] ? [{ locale: l, ...d.translations[l]! }] : [],
  );
  const base = {
    linkTo: d.linkTo,
    enabled: d.enabled,
    startsAt: d.startsAt,
    endsAt: d.endsAt,
    ...(url !== undefined ? { imageUrl: url } : {}),
  };
  const saved = await prisma.$transaction(async (tx) => {
    if (existing) {
      await tx.bannerTranslation.deleteMany({ where: { bannerId: existing.id } });
      return tx.banner.update({
        where: { id: existing.id },
        data: { ...base, translations: { create: translations } },
      });
    }
    const last = await tx.banner.aggregate({ where: { blockId }, _max: { position: true } });
    return tx.banner.create({
      data: {
        ...base,
        blockId,
        position: (last._max.position ?? -1) + 1,
        translations: { create: translations },
      },
    });
  });
  if (existing?.imageUrl && url !== undefined && existing.imageUrl !== url)
    await deleteUploadByUrl(existing.imageUrl);
  await writeAudit({
    adminUserId: adminId,
    action: existing ? 'homepage.banner.update' : 'homepage.banner.create',
    entityType: 'Banner',
    entityId: saved.id,
    after: { blockId, enabled: d.enabled },
  });
  return { ok: true, id: saved.id };
}

export async function moveBanner(adminId: string, id: string, dir: 'up' | 'down'): Promise<void> {
  const b = await prisma.banner.findUnique({ where: { id }, select: { blockId: true } });
  if (!b?.blockId) return;
  const rows = await prisma.banner.findMany({
    where: { blockId: b.blockId },
    orderBy: [{ position: 'asc' }, { id: 'asc' }],
    select: { id: true },
  });
  const order = moveInOrder(
    rows.map((r) => r.id),
    id,
    dir,
  );
  await prisma.$transaction(
    order.map((bid, i) => prisma.banner.update({ where: { id: bid }, data: { position: i } })),
  );
  await writeAudit({
    adminUserId: adminId,
    action: 'homepage.banner.move',
    entityType: 'Banner',
    entityId: id,
    after: { dir },
  });
}

export async function deleteBanner(adminId: string, id: string): Promise<string | null> {
  const b = await prisma.banner.findUnique({ where: { id } });
  if (!b) return null;
  await prisma.banner.delete({ where: { id } });
  if (b.imageUrl) await deleteUploadByUrl(b.imageUrl);
  await writeAudit({
    adminUserId: adminId,
    action: 'homepage.banner.delete',
    entityType: 'Banner',
    entityId: id,
  });
  return b.blockId;
}

// ---------------------------------------------------------------- topbar

export type TopbarRow = {
  id: string;
  form: TopbarFormInput;
  status: Schedule;
};

export async function listTopbar(now = new Date()): Promise<TopbarRow[]> {
  const rows = await prisma.topbarMessage.findMany({
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    include: { translations: true },
  });
  return rows.map((m) => {
    const form = emptyTopbarForm();
    form.enabled = m.enabled;
    form.startsAt = local(m.startsAt);
    form.endsAt = local(m.endsAt);
    for (const t of m.translations) form.text[t.locale as Loc] = t.text;
    return { id: m.id, form, status: scheduleStatus(m, now) };
  });
}

export async function saveTopbar(
  adminId: string,
  id: string | null,
  input: TopbarFormInput,
): Promise<
  { ok: true; id: string } | { ok: false; errors: Record<string, string>; code?: string }
> {
  const v = validateTopbarForm(input, SHOP_TIME_ZONE);
  if (!v.data) return { ok: false, errors: v.errors };
  const d = v.data;
  if (id && !(await prisma.topbarMessage.findUnique({ where: { id }, select: { id: true } })))
    return { ok: false, errors: {}, code: 'not_found' };
  const translations = LOCALES3.flatMap((l) =>
    d.texts[l] ? [{ locale: l, text: d.texts[l]! }] : [],
  );
  const base = { enabled: d.enabled, startsAt: d.startsAt, endsAt: d.endsAt };
  const saved = await prisma.$transaction(async (tx) => {
    if (id) {
      await tx.topbarMessageTranslation.deleteMany({ where: { messageId: id } });
      return tx.topbarMessage.update({
        where: { id },
        data: { ...base, translations: { create: translations } },
      });
    }
    const last = await tx.topbarMessage.aggregate({ _max: { position: true } });
    return tx.topbarMessage.create({
      data: {
        ...base,
        position: (last._max.position ?? 0) + 1,
        translations: { create: translations },
      },
    });
  });
  await writeAudit({
    adminUserId: adminId,
    action: id ? 'topbar.update' : 'topbar.create',
    entityType: 'TopbarMessage',
    entityId: saved.id,
    after: { ...base, ro: d.texts.ro },
  });
  return { ok: true, id: saved.id };
}

export async function moveTopbar(adminId: string, id: string, dir: 'up' | 'down'): Promise<void> {
  const rows = await prisma.topbarMessage.findMany({
    orderBy: [{ position: 'asc' }, { createdAt: 'asc' }],
    select: { id: true },
  });
  const order = moveInOrder(
    rows.map((r) => r.id),
    id,
    dir,
  );
  await prisma.$transaction(
    order.map((mid, i) =>
      prisma.topbarMessage.update({ where: { id: mid }, data: { position: i + 1 } }),
    ),
  );
  await writeAudit({
    adminUserId: adminId,
    action: 'topbar.move',
    entityType: 'TopbarMessage',
    entityId: id,
    after: { dir },
  });
}

export async function deleteTopbar(adminId: string, id: string): Promise<boolean> {
  const r = await prisma.topbarMessage.deleteMany({ where: { id } });
  if (r.count)
    await writeAudit({
      adminUserId: adminId,
      action: 'topbar.delete',
      entityType: 'TopbarMessage',
      entityId: id,
    });
  return r.count > 0;
}
