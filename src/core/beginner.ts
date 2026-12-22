import { build, type Built } from './generate.js';
import type { RoomSpec } from './menu.js';
import { rng } from './rng.js';
import { begin, BREATHE, distances, Sim, type Action } from './sim.js';

/**
 * Plays a room the way a new player might: heads straight for the goal, avoids
 * danger that is one step away, breathes when panicked, and slips up one time in ten.
 */
export function beginnerWins(b: Built, seed: number): boolean {
  const { room } = b, sim = new Sim(room), r = rng(seed);
  const tv = distances(room.walls, room.tv), bed = distances(room.walls, room.bed), phone = room.phone < 0 ? bed : distances(room.walls, room.phone);
  let s = begin(room);
  for (let i = 0; i < 120 && !s.over; i++) {
    const goal = !s.show ? tv : !s.phone ? phone : bed;
    const moves = ([0, 1, 2, 3, BREATHE] as Action[]).map((a) => ({ a, next: sim.turn(s, a) })).filter((m) => !m.next.bumped);
    const safe = moves.filter((m) => m.next.state.over !== 'lost'), breath = safe.find((m) => m.a === BREATHE);
    let pick = moves[0];
    if (r.next() < 0.1) pick = r.pick(moves);
    else if (breath && s.panic >= 4 && !s.watching) pick = breath;
    else if (safe.length) {
      const cost = (m: (typeof moves)[number]) => goal[m.next.state.pos] + (m.a === BREATHE ? 0.6 : 0) + r.next() * 0.3;
      pick = safe.map((m) => ({ m, c: cost(m) })).sort((x, y) => x.c - y.c)[0].m;
    }
    s = pick.next.state;
  }
  return s.over === 'won';
}

/** How often that beginner gets to bed, from 0 to 1. */
export function ease(b: Built, games = 24): number {
  let won = 0;
  for (let i = 0; i < games; i++) won += Number(beginnerWins(b, i * 977 + 5));
  return won / games;
}

/** Some choices are slow to arrange. Counting attempts, not time, keeps shared rooms the same on every device. */
const MAX_ATTEMPTS = 45;

/** The first room is as kind as we can make it. After that, rooms get harder as you win. */
export const target = (wins: number) => [1, 0.7, 0.55, 0.45][wins] ?? 0.35;

/**
 * Arranges the same choices several ways and keeps the one closest to the wanted difficulty.
 * `patience` stops the search early on slow devices. Leave it out where everyone must get the same room.
 */
export function fair(spec: RoomSpec, seed: number, wanted: number, options = 12, patience = Infinity): Built {
  const until = patience === Infinity ? Infinity : performance.now() + patience;
  let best: Built | null = null, gap = Infinity, attempts = 0;
  for (let i = 0; i < options && (!best || (attempts < MAX_ATTEMPTS && performance.now() < until)); i++) {
    const b = build(spec, (seed + i * 37) >>> 0), g = Math.abs(ease(b) - wanted) + b.dropped.length;
    attempts += b.attempts;
    if (g < gap) { best = b; gap = g; }
  }
  return { ...best!, attempts };
}
