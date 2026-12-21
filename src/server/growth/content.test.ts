import { describe, expect, it } from 'vitest';
import { defaultVoice } from '@/domain/growth/brand-voice';
import type { GuideBody } from '@/domain/growth/content';
import { testDeps } from '@/server/ai/test-support';
import {
  approveDraft,
  bulkApprove,
  commentOn,
  createContent,
  draftFromIdea,
  generateDraft,
  moveDraft,
  publishDue,
  rejectDraft,
  restoreVersion,
  saveBody,
  scheduleDraft,
  type ContentDeps,
  type ContentRow,
  type ContentStore,
} from './content';

const NOW = new Date('2027-01-10T10:00:00Z');

function memoryStore(): ContentStore & { rows: ContentRow[] } {
  const rows: ContentRow[] = [];
  return {
    rows,
    async create(c) {
      const row: ContentRow = {
        id: `d${rows.length + 1}`,
        planId: null,
        status: 'idea',
        body: { title: '', excerpt: '', body: '', seoTitle: '', seoDescription: '' },
        issues: [],
        versions: [],
        comments: [],
        aiGenerated: false,
        aiJobId: null,
        approvedBy: null,
        approvedAt: null,
        publishedAt: null,
        ...c,
      };
      rows.push(row);
      return row;
    },
    async get(id) {
      return rows.find((r) => r.id === id) ?? null;
    },
    async update(id, patch) {
      Object.assign(
        rows.find((r) => r.id === id)!,
        patch,
      );
    },
    async due(today) {
      return rows.filter((r) => r.status === 'scheduled' && r.plannedOn! <= today);
    },
    async byEntityRef(ref) {
      return rows.find((r) => r.entityRef === ref) ?? null;
    },
  };
}

function harness() {
  const store = memoryStore();
  const ai = testDeps();
  const guides: { body: GuideBody; locale: string; adminId: string; published: boolean }[] = [];
  let slugTaken = false;
  let now = NOW;
  const deps: ContentDeps = {
    now: () => now,
    store,
    products: async (skus) =>
      skus.map((s) => ({ name: `Product ${s}`, description: 'Rucsac negru.' })),
    createGuide: async (body, locale, adminId) => {
      if (slugTaken) return { ok: false, errors: { 'ro.slug': 'slug_taken' } };
      guides.push({ body, locale, adminId, published: false });
      return { ok: true, id: `g${guides.length}` };
    },
    publishGuide: async (id) => {
      const g = guides[Number(id.slice(1)) - 1];
      if (!g) return false;
      g.published = true;
      return true;
    },
    siteHost: async () => 'shop.example',
    ai,
    promptContext: async (locale) => ({
      voice: defaultVoice(locale),
      glossary: [],
      glossaryLocales: [locale],
      examples: [],
    }),
  };
  return {
    deps,
    store,
    ai,
    guides,
    setNow: (d: Date) => (now = d),
    takeSlug: () => (slugTaken = true),
  };
}
type H = ReturnType<typeof harness>;

const idea = (h: H, title = 'Cum alegi un bagaj de cabină') =>
  createContent(
    {
      channel: 'guide',
      locale: 'ro',
      title,
      brief: '',
      campaignId: null,
      entityRef: null,
      plannedOn: null,
    },
    h.deps,
  );

describe('the guide flow: idea → AI draft → edit → approval → schedule → publication', () => {
  it('runs end to end and records who wrote and who approved', async () => {
    const h = harness();
    const row = await idea(h);
    expect(row.status).toBe('idea');

    const g = await generateDraft(
      { id: row.id, skus: ['A1'], outline: ['Dimensiuni', 'Greutate'] },
      h.deps,
    );
    expect(g).toEqual({ status: 'ok', issues: [] });
    const d = h.store.rows[0]!;
    expect(d).toMatchObject({ status: 'draft', aiGenerated: true });
    expect(d.aiJobId).toBeTruthy();
    expect(d.body.body).toContain('<h2>');
    expect(d.versions).toHaveLength(1);
    expect(d.versions[0]!.kind).toBe('ai');
    expect(h.guides).toHaveLength(0); // nothing filed before approval

    const s = await saveBody(
      { id: row.id, body: { ...d.body, title: 'Ghid: bagaj de cabină' }, adminId: 'editor1' },
      h.deps,
    );
    expect(s).toEqual({ ok: true, issues: [] });
    expect(h.store.rows[0]!.versions.map((v) => v.kind)).toEqual(['ai', 'edit']);

    const a = await approveDraft({ id: row.id, adminId: 'editor1' }, h.deps);
    expect(a).toEqual({ ok: true, guideId: 'g1' });
    expect(h.guides[0]).toMatchObject({ locale: 'ro', adminId: 'editor1', published: false });
    expect(h.store.rows[0]).toMatchObject({
      status: 'approved',
      approvedBy: 'editor1',
      entityRef: 'guide:g1',
    });

    // not live until the day: schedule, the worker runs the day before and on the day
    expect(await scheduleDraft({ id: row.id, day: '2027-01-12' }, h.deps)).toEqual({ ok: true });
    h.setNow(new Date('2027-01-11T10:00:00Z'));
    expect(await publishDue(h.deps)).toEqual({ published: 0 });
    expect(h.guides[0]!.published).toBe(false);
    h.setNow(new Date('2027-01-12T06:00:00Z'));
    expect(await publishDue(h.deps)).toEqual({ published: 1 });
    expect(h.guides[0]!.published).toBe(true);
    expect(h.store.rows[0]!.status).toBe('published');
    expect(await publishDue(h.deps)).toEqual({ published: 0 });
  });

  it('a draft cannot be approved while problems are open, and approval is not repeatable', async () => {
    const h = harness();
    const row = await idea(h);
    await generateDraft({ id: row.id }, h.deps);
    await saveBody(
      { id: row.id, body: { ...h.store.rows[0]!.body, excerpt: 'x'.repeat(500) }, adminId: 'e' },
      h.deps,
    );
    expect(h.store.rows[0]!.issues).toContain('excerpt:too_long');
    expect(await approveDraft({ id: row.id, adminId: 'e' }, h.deps)).toEqual({
      ok: false,
      code: 'issues',
    });
    expect(h.guides).toHaveLength(0);
    await saveBody(
      { id: row.id, body: { ...h.store.rows[0]!.body, excerpt: 'Scurt.' }, adminId: 'e' },
      h.deps,
    );
    expect((await approveDraft({ id: row.id, adminId: 'e' }, h.deps)).ok).toBe(true);
    expect(await approveDraft({ id: row.id, adminId: 'e' }, h.deps)).toEqual({
      ok: false,
      code: 'locked',
    });
    expect(h.guides).toHaveLength(1);
  });

  it('a refused guide (taken slug) leaves the draft a draft', async () => {
    const h = harness();
    const row = await idea(h);
    await generateDraft({ id: row.id }, h.deps);
    h.takeSlug();
    const r = await approveDraft({ id: row.id, adminId: 'e' }, h.deps);
    expect(r).toMatchObject({ ok: false, code: 'guide', errors: { 'ro.slug': 'slug_taken' } });
    expect(h.store.rows[0]).toMatchObject({ status: 'draft', approvedBy: null });
  });
});

describe('generating', () => {
  it('only guides are written here; other channels keep their own editors', async () => {
    const h = harness();
    const row = await createContent(
      {
        channel: 'email',
        locale: 'ro',
        title: 'Mail',
        brief: '',
        campaignId: null,
        entityRef: null,
        plannedOn: null,
      },
      h.deps,
    );
    expect(await generateDraft({ id: row.id }, h.deps)).toEqual({ status: 'external' });
    expect(h.ai.provider.calls).toHaveLength(0);
  });
  it('reports a missing AI budget without touching the item', async () => {
    const h = harness();
    const row = await idea(h);
    h.ai.settings.budgetMicro = 0;
    expect((await generateDraft({ id: row.id }, h.deps)).status).toBe('budget');
    expect(h.store.rows[0]!.status).toBe('idea');
  });
  it('gives the model only the topic, outline and product facts, never personal data', async () => {
    const h = harness();
    const row = await idea(h);
    await generateDraft({ id: row.id, skus: ['A1'], queries: ['bagaj cabina'] }, h.deps);
    const user = String((h.ai.provider.calls[0] as { user: string }).user);
    expect(user).toContain('Cum alegi un bagaj de cabină');
    expect(user).toContain('Product A1');
    expect(user).not.toMatch(/@|customer/i);
  });
  it('an approved draft is not regenerated', async () => {
    const h = harness();
    const row = await idea(h);
    await generateDraft({ id: row.id }, h.deps);
    await approveDraft({ id: row.id, adminId: 'e' }, h.deps);
    expect(await generateDraft({ id: row.id }, h.deps)).toEqual({ status: 'locked' });
  });
});

describe('bulk approval', () => {
  it('approves clean low-risk drafts and skips everything else', async () => {
    const h = harness();
    const a = await idea(h, 'A');
    const b = await idea(h, 'B');
    const c = await idea(h, 'C'); // only an idea
    const mail = await createContent(
      {
        channel: 'email',
        locale: 'ro',
        title: 'M',
        brief: '',
        campaignId: null,
        entityRef: null,
        plannedOn: null,
      },
      h.deps,
    );
    await generateDraft({ id: a.id }, h.deps);
    await generateDraft({ id: b.id }, h.deps);
    h.store.rows[1]!.issues = ['body:required']; // b has an open problem
    h.store.rows[3]!.status = 'draft'; // a mail draft must never be bulk approved
    const r = await bulkApprove({ ids: [a.id, b.id, c.id, mail.id, 'nope'], adminId: 'e' }, h.deps);
    expect(r).toEqual({ approved: 1, skipped: 4 });
    expect(h.store.rows.map((x) => x.status)).toEqual(['approved', 'draft', 'idea', 'draft']);
    expect(h.guides).toHaveLength(1);
  });
});

describe('versions and comments', () => {
  it('restores an earlier version as a new one', async () => {
    const h = harness();
    const row = await idea(h);
    await generateDraft({ id: row.id }, h.deps);
    const first = h.store.rows[0]!.body;
    await saveBody({ id: row.id, body: { ...first, title: 'Altceva' }, adminId: 'e' }, h.deps);
    const r = await restoreVersion({ id: row.id, index: 0, adminId: 'e' }, h.deps);
    expect(r.ok).toBe(true);
    expect(h.store.rows[0]!.body.title).toBe(first.title);
    expect(h.store.rows[0]!.versions.map((v) => v.kind)).toEqual(['ai', 'edit', 'restore']);
    expect(await restoreVersion({ id: row.id, index: 9, adminId: 'e' }, h.deps)).toEqual({
      ok: false,
      code: 'not_found',
    });
  });
  it('keeps comments with the author, and refuses empty ones', async () => {
    const h = harness();
    const row = await idea(h);
    expect(
      await commentOn(
        { id: row.id, adminId: 'a1', name: 'Anna', text: 'Rövidebb lehetne.' },
        h.deps,
      ),
    ).toEqual({ ok: true });
    expect(h.store.rows[0]!.comments).toMatchObject([
      { by: 'a1', name: 'Anna', text: 'Rövidebb lehetne.' },
    ]);
    expect(await commentOn({ id: row.id, adminId: 'a1', name: 'Anna', text: ' ' }, h.deps)).toEqual(
      {
        ok: false,
        code: 'required',
      },
    );
  });
  it('no edits once approved', async () => {
    const h = harness();
    const row = await idea(h);
    await generateDraft({ id: row.id }, h.deps);
    await approveDraft({ id: row.id, adminId: 'e' }, h.deps);
    expect(
      await saveBody({ id: row.id, body: h.store.rows[0]!.body, adminId: 'e' }, h.deps),
    ).toEqual({
      ok: false,
      code: 'locked',
    });
  });
});

describe('scheduling and the calendar', () => {
  it('schedules only approved guides, today or later', async () => {
    const h = harness();
    const row = await idea(h);
    expect(await scheduleDraft({ id: row.id, day: '2027-01-12' }, h.deps)).toEqual({
      ok: false,
      code: 'locked',
    });
    await generateDraft({ id: row.id }, h.deps);
    await approveDraft({ id: row.id, adminId: 'e' }, h.deps);
    expect(await scheduleDraft({ id: row.id, day: '2027-01-09' }, h.deps)).toEqual({
      ok: false,
      code: 'past',
    });
    expect(await scheduleDraft({ id: row.id, day: '2028-01-01' }, h.deps)).toEqual({
      ok: false,
      code: 'too_far',
    });
    expect(await scheduleDraft({ id: row.id, day: 'x' }, h.deps)).toEqual({
      ok: false,
      code: 'invalid',
    });
    expect(await scheduleDraft({ id: row.id, day: '2027-01-10' }, h.deps)).toEqual({ ok: true });
  });
  it('dragging moves the planned day; a scheduled guide may not go into the past; published ones do not move', async () => {
    const h = harness();
    const row = await idea(h);
    expect(await moveDraft({ id: row.id, day: '2027-01-20' }, h.deps)).toEqual({ ok: true });
    expect(h.store.rows[0]!.plannedOn).toBe('2027-01-20');
    await generateDraft({ id: row.id }, h.deps);
    await approveDraft({ id: row.id, adminId: 'e' }, h.deps);
    await scheduleDraft({ id: row.id, day: '2027-01-15' }, h.deps);
    expect(await moveDraft({ id: row.id, day: '2027-01-05' }, h.deps)).toEqual({
      ok: false,
      code: 'past',
    });
    expect(await moveDraft({ id: row.id, day: '2027-01-16' }, h.deps)).toEqual({ ok: true });
    h.store.rows[0]!.status = 'published';
    expect(await moveDraft({ id: row.id, day: '2027-01-18' }, h.deps)).toEqual({
      ok: false,
      code: 'locked',
    });
  });
  it('a rejected idea stays out of the publish queue', async () => {
    const h = harness();
    const row = await idea(h);
    expect(await rejectDraft(row.id, h.deps)).toEqual({ ok: true });
    expect(await rejectDraft(row.id, h.deps)).toEqual({ ok: false });
  });
});

describe('SEO guide ideas', () => {
  it('turn into one draft per idea, written from the outline and the searches', async () => {
    const h = harness();
    const a = {
      recId: 'r1',
      title: 'Bagaj de cabină',
      outline: ['Dimensiuni', 'Greutate'],
      queries: ['bagaj cabina'],
      locale: 'ro' as const,
    };
    const first = await draftFromIdea(a, h.deps);
    expect(first.result).toMatchObject({ status: 'ok' });
    expect(h.store.rows[0]).toMatchObject({
      status: 'draft',
      entityRef: 'rec:r1',
      aiGenerated: true,
    });
    expect(h.store.rows[0]!.body.body).toContain('Dimensiuni');
    const calls = h.ai.provider.calls.length;
    const again = await draftFromIdea(a, h.deps);
    expect(again.id).toBe(first.id);
    expect(h.store.rows).toHaveLength(1);
    expect(h.ai.provider.calls).toHaveLength(calls); // no second AI request
  });
});
