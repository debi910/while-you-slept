/**
 * The fixed menu. The AI may only choose from these lists; it never places
 * anything itself. Code turns the choices into a room and proves it beatable.
 */
export const TRAPS = {
  spikes: { cost: 1, plain: 'spikes that rise every third step' },
  crumble: { cost: 1, plain: 'floor that falls away behind you' },
  conveyor: { cost: 1, plain: 'floor that drags you sideways' },
  teleport: { cost: 1, plain: 'two holes that lead to each other' },
  phone: { cost: 1, plain: 'a buzzing phone you must put away before bed' },
  lane: { cost: 2, plain: 'something fired across the room every fourth step' },
  patrol: { cost: 2, plain: 'a guard walking back and forth' },
  ice: { cost: 2, plain: 'floor you slide across' },
} as const;
export type Trap = keyof typeof TRAPS;

export const RULES = {
  none: { cost: 0, plain: 'no extra rule' },
  rush: { cost: 1, plain: 'the alarm is close, so steps are limited' },
  dark: { cost: 2, plain: 'you only see what is near you' },
  mirror: { cost: 2, plain: 'left and right are swapped' },
} as const;
export type Rule = keyof typeof RULES;

export const LAYOUTS = ['open', 'corridors', 'islands', 'spiral', 'cross', 'split'] as const;
export type Layout = (typeof LAYOUTS)[number];
export const THEMES = ['classroom', 'stage', 'office', 'kitchen', 'party', 'library'] as const;
export type Theme = (typeof THEMES)[number];
export const BODIES = ['blob', 'tower', 'spiky', 'book', 'screen', 'cloud'] as const;
export type Body = (typeof BODIES)[number];
export const COLOURS = ['red', 'gold', 'teal', 'plum', 'blue', 'moss'] as const;
export type Colour = (typeof COLOURS)[number];

export const STARS = ['goat', 'duck', 'robot', 'snail', 'cake', 'octopus'] as const;
export type Star = (typeof STARS)[number];
export const SETS = ['meadow', 'sea', 'space', 'city', 'kitchen', 'desert'] as const;
export type SetName = (typeof SETS)[number];

export const BUDGET = 4;
export const MAX_TRAPS = 3;
/** Pairs that fight each other: both move you, or you cannot stop in time. */
export const BANNED: readonly (readonly [Trap, Trap])[] = [
  ['ice', 'conveyor'],
  ['ice', 'crumble'],
];

export interface TrapChoice { type: Trap; label: string; because: string }
export interface RoomSpec {
  name: string;
  theme: Theme;
  layout: Layout;
  traps: TrapChoice[];
  rule: Rule;
  ruleBecause: string;
  worry: { name: string; body: Body; colour: Colour; eyes: number; loud: string[]; quiet: string[] };
  /** what is on TV: something silly that has nothing to do with the worry */
  show: { title: string; star: Star; set: SetName; captions: string[] };
  morning: string;
}

export const costOf = (traps: readonly Trap[], rule: Rule) =>
  traps.reduce((sum, t) => sum + TRAPS[t].cost, 0) + RULES[rule].cost;

export function allowed(traps: readonly Trap[], rule: Rule): boolean {
  return traps.length >= 1 && traps.length <= MAX_TRAPS && new Set(traps).size === traps.length
    && costOf(traps, rule) <= BUDGET
    && !BANNED.some(([a, b]) => traps.includes(a) && traps.includes(b));
}

export function allCombinations(): { traps: Trap[]; rule: Rule }[] {
  const names = Object.keys(TRAPS) as Trap[];
  const out: { traps: Trap[]; rule: Rule }[] = [];
  for (let mask = 1; mask < 1 << names.length; mask++) {
    const traps = names.filter((_, i) => mask & (1 << i));
    for (const rule of Object.keys(RULES) as Rule[]) if (allowed(traps, rule)) out.push({ traps, rule });
  }
  return out;
}

const text = (v: unknown, max: number, fallback: string) => {
  if (typeof v !== 'string') return fallback;
  const clean = v.replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  if (clean.length <= max) return clean;
  return clean.slice(0, max + 1).replace(/\s+\S*$/, '').slice(0, max);
};
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;
const lines = (v: unknown, fallback: string[]) => {
  const got = Array.isArray(v) ? v.map((x) => text(x, 60, '')).filter(Boolean).slice(0, 4) : [];
  return got.length >= 2 ? got : fallback;
};

/** Turns anything (AI output, a shared link, a database row) into a legal room choice. */
export function sanitize(raw: unknown): RoomSpec {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>;
  let rule = oneOf(r.rule, Object.keys(RULES) as Rule[], 'none');
  const traps: TrapChoice[] = [];
  for (const t of Array.isArray(r.traps) ? r.traps.slice(0, 8) : []) {
    const type = t?.type as Trap;
    if (!Object.hasOwn(TRAPS, String(type))) continue;
    const next = [...traps.map((x) => x.type), type];
    if (!allowed(next, 'none')) continue;
    traps.push({ type, label: text(t.label, 32, TRAPS[type].plain), because: text(t.because, 48, '') });
  }
  if (!traps.length) traps.push({ type: 'spikes', label: 'prickly thoughts', because: '' });
  if (!allowed(traps.map((t) => t.type), rule)) rule = 'none';
  const w = (r.worry ?? {}) as Record<string, any>;
  return {
    name: text(r.name, 28, 'The Unnamed Worry'),
    theme: oneOf(r.theme, THEMES, 'library'),
    layout: oneOf(r.layout, LAYOUTS, 'open'),
    traps, rule,
    ruleBecause: text(r.ruleBecause, 48, ''),
    worry: {
      name: text(w.name, 24, 'The Worry'),
      body: oneOf(w.body, BODIES, 'blob'),
      colour: oneOf(w.colour, COLOURS, 'red'),
      eyes: Math.min(5, Math.max(1, Math.round(Number(w.eyes)) || 2)),
      loud: lines(w.loud, ['What if it all goes wrong?', 'You should have done more.']),
      quiet: lines(w.quiet, ['It is one day.', 'You can start with one thing.']),
    },
    show: {
      title: text(r.show?.title, 32, 'Goat Court'),
      star: oneOf(r.show?.star, STARS, 'goat'),
      set: oneOf(r.show?.set, SETS, 'city'),
      captions: lines(r.show?.captions, ['The goat objects.', 'The judge is also a goat.', 'Everyone eats the evidence.']),
    },
    morning: text(r.morning, 120, 'It looked bigger in the dark.'),
  };
}
