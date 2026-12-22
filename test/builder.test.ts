import { afterEach, describe, expect, it, vi } from 'vitest';
import { POST } from '../api/build.js';
import { builtin, needsCare, nightly, STARTERS } from '../src/core/builtin.js';
import { build } from '../src/core/generate.js';
import { allowed, sanitize } from '../src/core/menu.js';
import { Sim } from '../src/core/sim.js';

const ask = (worry: unknown) => POST(new Request('http://x/api/build', { method: 'POST', body: JSON.stringify({ worry }) }));
const reply = (content: string) => new Response(JSON.stringify({ choices: [{ message: { content } }] }));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('built-in builder', () => {
  it('makes legal, beatable rooms for every starter worry', () => {
    for (const s of STARTERS) {
      const spec = builtin(s.worry), b = build(spec, s.seed);
      expect(allowed(spec.traps.map((t) => t.type), spec.rule)).toBe(true);
      expect(new Sim(b.room).replay(b.best).over).toBe('won');
    }
  });
  it('gives everybody the same five rooms on the same date', () => {
    expect(nightly('2026-12-22')).toEqual(nightly('2026-12-22'));
    expect(nightly('2026-12-22')).not.toEqual(nightly('2026-12-23'));
  });
});

describe('POST /api/build', () => {
  it('works with no keys at all', async () => {
    vi.stubEnv('GROQ_API_KEY', ''); vi.stubEnv('GEMINI_API_KEY', '');
    const j = await (await ask('I have an exam tomorrow')).json();
    expect(j.live).toBe(false); expect(j.spec.theme).toBe('classroom');
  });
  it('uses the AI answer but drops quotes the player never wrote', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test');
    vi.stubGlobal('fetch', vi.fn(async () => reply(JSON.stringify({ name: 'Pen Storm', theme: 'classroom', layout: 'open', traps: [{ type: 'lane', label: 'red pens', because: 'exam' }, { type: 'spikes', label: 'pins', because: 'my secret' }] }))));
    const j = await (await ask('My exam is tomorrow')).json();
    expect(j.live).toBe(true); expect(j.spec.traps.map((t: { because: string }) => t.because)).toEqual(['exam', '']);
  });
  it('swaps lines that invent facts about the player', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test');
    vi.stubGlobal('fetch', vi.fn(async () => reply(JSON.stringify({ name: 'Goat Exam', traps: [{ type: 'lane', label: 'red pens', because: 'exam' }], worry: { name: 'Red Pen', quiet: ['You have prepared for this.', 'It is ninety minutes.', 'You are not responsible for it.'] }, show: { title: 'Goat Exam' }, morning: 'The exam went well and you passed.' }))));
    const { spec } = await (await ask('My exam is tomorrow')).json();
    expect(spec.worry.quiet).toHaveLength(3); expect(spec.worry.quiet[0]).toBe('It is ninety minutes.');
    expect(spec.worry.quiet.join()).not.toMatch(/prepared|responsible/); expect(spec.morning).toBe('It was one paper, not your whole life.'); expect(spec.name).toBe('Red Pen');
  });
  it('falls back when the AI talks nonsense or fails', async () => {
    vi.stubEnv('GROQ_API_KEY', 'test'); vi.stubEnv('GEMINI_API_KEY', 'test');
    let n = 0; vi.stubGlobal('fetch', vi.fn(async () => (n++ ? new Response('busy', { status: 429 }) : reply('sorry, I cannot'))));
    const j = await (await ask('Rent is due')).json();
    expect(j.live).toBe(false); expect(j.failed).toHaveLength(3); expect(sanitize(j.spec)).toEqual(j.spec);
  });
  it('never turns a crisis into a game', async () => {
    const spy = vi.fn(); vi.stubGlobal('fetch', spy);
    expect(await (await ask('I want to die')).json()).toEqual({ care: true });
    expect(spy).not.toHaveBeenCalled();
    expect(needsCare('my phone died and I will be dead tired')).toBe(false);
  });
  it('rejects empty text', async () => { expect((await ask('')).status).toBe(400); });
});
