import { describe, expect, it, vi } from 'vitest';
import { defaultVoice } from '@/domain/growth/brand-voice';
import { emptyPriceFacts } from '@/domain/growth/quality-checks';
import { createLinkProbe } from './link-probe';
import { runQualityGate, type GateFacts, type GateItem } from './quality-gate';
import { testDeps } from './test-support';

const facts = (over: Partial<GateFacts> = {}): GateFacts => ({
  prices: emptyPriceFacts(),
  product: { text: 'Rucsac de oraș, poliester, negru, 22 L, 0,6 kg' },
  links: { ownHosts: ['zellia.ro'], requireUtm: false },
  ...over,
});
const item = (text: string, over: Partial<GateItem> = {}): GateItem => ({
  channel: 'product_copy',
  field: 'body',
  locale: 'ro',
  text,
  ...over,
});
const base = { voice: defaultVoice('ro'), glossary: [] };
const GOOD = 'Rucsac negru din poliester, 22 L, ușor și practic pentru oraș.';

describe('runQualityGate', () => {
  it('passes a clean text and books the editor call', async () => {
    const deps = testDeps();
    const r = await runQualityGate(item(GOOD), { ...base, facts: facts(), deps });
    expect(r).toMatchObject({ status: 'passed', fixed: false, editor: 'scored', reasons: [] });
    expect(r.scores).toEqual({ naturalness: 5, brandVoice: 5, clarity: 5, persuasiveness: 4 });
    expect(r.jobIds).toHaveLength(1);
    expect(deps.store.rows).toHaveLength(1);
    expect(deps.store.rows[0]).toMatchObject({ kind: 'quality_check', status: 'SUCCEEDED' });
  });

  it('runs the editor on the cheap, sync route with the brand voice in the cached prefix', async () => {
    const deps = testDeps();
    await runQualityGate(item(GOOD), { ...base, facts: facts(), deps });
    const call = deps.provider.calls[0]!;
    expect(call.model).toBe('claude-haiku-5-5');
    expect(call.effort).toBe('low');
    expect(call.prefix.join('\n')).toContain('BRAND VOICE (ro)');
    expect(call.user).toContain(GOOD);
  });

  it('does not pay for the editor when a deterministic check fails and there is no rewrite', async () => {
    const deps = testDeps();
    const r = await runQualityGate(item('Rucsac din piele, ţară'), {
      ...base,
      facts: facts(),
      deps,
    });
    expect(r.status).toBe('needs_changes');
    expect(r.editor).toBe('not_run');
    expect(r.reasons).toEqual(
      expect.arrayContaining(['cedilla_diacritics: ţ', 'invented_attribute: leather']),
    );
    expect(deps.provider.calls).toHaveLength(0);
    expect(deps.store.rows).toHaveLength(0);
  });

  it('one fix round repairs a deterministic failure, then the editor scores the new text', async () => {
    const deps = testDeps();
    const rewrite = vi.fn(async (_f: string[], _t: string) => GOOD);
    const r = await runQualityGate(item('Rucsac din piele naturală, ţară'), {
      ...base,
      facts: facts(),
      deps,
      rewrite,
    });
    expect(rewrite).toHaveBeenCalledTimes(1);
    expect(rewrite.mock.calls[0]![0]).toContain('invented_attribute: leather');
    expect(r).toMatchObject({ status: 'passed', fixed: true, text: GOOD, editor: 'scored' });
    expect(deps.provider.calls).toHaveLength(1);
  });

  it('a low editor score gets one fix round with the editor notes; a good rewrite passes', async () => {
    const deps = testDeps();
    const rewrite = vi.fn(async (_f: string[], _t: string) => GOOD);
    const r = await runQualityGate(item(`${GOOD} [[low]]`), {
      ...base,
      facts: facts(),
      deps,
      rewrite,
    });
    expect(rewrite).toHaveBeenCalledTimes(1);
    const feedback = rewrite.mock.calls[0]![0];
    expect(feedback).toEqual(
      expect.arrayContaining(['naturalness: 3/5', 'persuasiveness: 2/5', 'Sounds like a template']),
    );
    expect(r).toMatchObject({ status: 'passed', fixed: true });
    expect(deps.provider.calls).toHaveLength(2);
  });

  it('still below the bar after the fix round: needs_changes with the reasons, no second fix', async () => {
    const deps = testDeps();
    const rewrite = vi.fn(async (_f: string[], _t: string) => `${GOOD} [[low]] altfel`);
    const r = await runQualityGate(item(`${GOOD} [[low]]`), {
      ...base,
      facts: facts(),
      deps,
      rewrite,
    });
    expect(rewrite).toHaveBeenCalledTimes(1);
    expect(r.status).toBe('needs_changes');
    expect(r.fixed).toBe(true);
    expect(r.reasons).toEqual(expect.arrayContaining(['naturalness: 3/5', 'persuasiveness: 2/5']));
    expect(r.issues.map((i) => i.code)).toContain('editor_low_score');
  });

  it('a rewrite that returns nothing or the same text is no fix', async () => {
    for (const out of [null, '', '  ', `${GOOD} [[low]]`]) {
      const r = await runQualityGate(item(`${GOOD} [[low]]`), {
        ...base,
        facts: facts(),
        deps: testDeps(),
        rewrite: async () => out,
      });
      expect(r).toMatchObject({ status: 'needs_changes', fixed: false });
    }
  });

  it('a fix that breaks a deterministic rule is still caught', async () => {
    const r = await runQualityGate(item('Rucsac ţară'), {
      ...base,
      facts: facts(),
      deps: testDeps(),
      rewrite: async () => 'Scrie la ion@example.com',
    });
    expect(r.status).toBe('needs_changes');
    expect(r.fixed).toBe(true);
    expect(r.reasons).toContain('personal_data: email');
  });

  it('without a connected AI the text is judged by the cheap checks alone', async () => {
    const deps = { ...testDeps(), provider: null };
    const r = await runQualityGate(item(GOOD), { ...base, facts: facts(), deps });
    expect(r).toMatchObject({ status: 'passed', editor: 'not_connected', scores: null });
  });

  it('an editor that cannot run (budget used up) does not clear the text', async () => {
    const d = testDeps();
    const deps = { ...d, settings: { ...d.settings, budgetMicro: 0 } };
    const r = await runQualityGate(item(GOOD), { ...base, facts: facts(), deps });
    expect(r).toMatchObject({ status: 'needs_changes', editor: 'unavailable' });
    expect(r.reasons).toContain('editor_unavailable');
  });

  it('checks the length of the field, prices against the facts and own links against the probe', async () => {
    const probe = vi.fn(async (u: string) => !u.includes('gone'));
    const text =
      'Vezi https://zellia.ro/ro/gone?utm_source=a&utm_medium=b&utm_campaign=c și https://zellia.ro/ro/ok?utm_source=a&utm_medium=b&utm_campaign=c';
    const r = await runQualityGate(item(text, { field: 'email_subject' }), {
      ...base,
      facts: facts({ links: { ownHosts: ['zellia.ro'], requireUtm: true } }),
      deps: testDeps(),
      probeLink: probe,
    });
    const codes = r.issues.map((i) => i.code);
    expect(codes).toEqual(expect.arrayContaining(['too_long', 'dead_link']));
    expect(probe).toHaveBeenCalledTimes(2);
    expect(r.issues.find((i) => i.code === 'dead_link')?.detail).toContain('/gone');
  });

  it('never probes a foreign host', async () => {
    const probe = vi.fn(async () => true);
    const r = await runQualityGate(item('https://example.com/x'), {
      ...base,
      facts: facts(),
      deps: testDeps(),
      probeLink: probe,
    });
    expect(probe).not.toHaveBeenCalled();
    expect(r.issues.map((i) => i.code)).toEqual(['external_link']);
  });
});

describe('createLinkProbe', () => {
  it('is alive below 400, dead on 404 and on network errors', async () => {
    const ok = createLinkProbe(async () => new Response(null, { status: 200 }));
    const gone = createLinkProbe(async () => new Response(null, { status: 404 }));
    const down = createLinkProbe(async () => {
      throw new Error('down');
    });
    expect(await ok('https://zellia.ro/')).toBe(true);
    expect(await gone('https://zellia.ro/')).toBe(false);
    expect(await down('https://zellia.ro/')).toBe(false);
  });
});
