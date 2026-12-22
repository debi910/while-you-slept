import type { Layout, RoomSpec, Trap } from './menu.js';
import { rng } from './rng.js';
import { BREATHE, CELLS, distances, NIGHT_STEPS, PATROL_LENGTH, neighbour, Sim, SIZE, xOf, yOf, type Action, type Room } from './sim.js';

export interface Built {
  room: Room;
  spec: RoomSpec;
  seed: number;
  best: Action[];
  /** traps the checker had to remove to keep the room beatable */
  dropped: Trap[];
  attempts: number;
}

const MAPS: Record<Layout, string[]> = {
  open: ['.........', '.........', '..#...#..', '.........', '....#....', '.........', '..#...#..', '.........', '.........'],
  corridors: ['.........', '.##.####.', '.........', '.###.###.', '.........', '.####.##.', '.........', '.##.####.', '.........'],
  islands: ['.........', '.##...##.', '.##...##.', '.........', '...##....', '...##....', '.........', '.##...##.', '.........'],
  spiral: ['.........', '.######..', '......#..', '.####.#..', '.#..#.#..', '.#....#..', '.#.####..', '.#.......', '.........'],
  cross: ['....#....', '.##...##.', '.#.....#.', '.........', '#...#...#', '.........', '.#.....#.', '.##...##.', '....#....'],
  split: ['....#....', '.#..#..#.', '.........', '....#....', '.#..#..#.', '....#....', '.........', '.#..#..#.', '....#....'],
};

function arrange(spec: RoomSpec, seed: number): Room | null {
  const r = rng(seed);
  const flipX = r.next() < 0.5, flipY = r.next() < 0.5, turn = r.next() < 0.5;
  const walls = Array.from({ length: CELLS }, (_, c) => {
    let x = xOf(c), y = yOf(c);
    if (turn) [x, y] = [y, x];
    if (flipX) x = SIZE - 1 - x;
    if (flipY) y = SIZE - 1 - y;
    return MAPS[spec.layout][y][x] === '#';
  });
  const free = walls.flatMap((w, c) => (w ? [] : [c]));

  // The bed sits against a back wall and the hero starts far from it.
  const beds = free.filter((c) => yOf(c) === 0 || xOf(c) === 0);
  const bed = r.pick(beds);
  const fromBed = distances(walls, bed);
  const starts = free.filter((c) => fromBed[c] >= 8);
  if (!starts.length) return null;
  const start = r.pick(starts);
  const fromStart = distances(walls, start);
  const spots = free.filter((c) => fromStart[c] >= 4 && fromBed[c] >= 4);
  if (!spots.length) return null;
  const tv = r.pick(spots);
  const fromTv = distances(walls, tv);
  const worries = free.filter((c) => fromStart[c] >= 4 && fromTv[c] <= 5 && c !== bed && c !== tv);
  if (!worries.length) return null;
  const worry = r.pick(worries);

  // The first two squares around the hero are always safe.
  const taken = new Set([bed, start, tv, worry]);
  const spare = (c: number) => !walls[c] && !taken.has(c) && fromStart[c] > 2;
  const useful = (c: number) =>
    fromStart[c] + fromTv[c] <= fromStart[tv] + 2 || fromTv[c] + fromBed[c] <= fromTv[bed] + 2;
  const take = (count: number, keep: (c: number) => boolean = () => true) => {
    const pool = r.shuffle(free.filter((c) => spare(c) && keep(c)));
    const got = [...pool.filter(useful), ...pool.filter((c) => !useful(c))].slice(0, count);
    got.forEach((c) => taken.add(c));
    return got;
  };

  const room: Room = {
    walls, start, bed, tv, worry, phone: -1, spikes: [], crumble: [], ice: [], conveyor: [],
    teleport: [], lanes: [], patrols: [], mirror: spec.rule === 'mirror', dark: spec.rule === 'dark', limit: NIGHT_STEPS,
  };
  for (const { type } of spec.traps) {
    if (type === 'phone') {
      const got = take(1, (c) => fromStart[c] >= 3);
      if (!got.length) return null;
      room.phone = got[0];
    } else if (type === 'patrol') {
      const runs: number[][] = [];
      for (const c of free) for (const dir of [1, 2]) {
        const run = [c];
        while (run.length < PATROL_LENGTH) {
          const n = neighbour(run[run.length - 1], dir);
          if (n < 0) break;
          run.push(n);
        }
        if (run.length === PATROL_LENGTH && run.every(spare)) runs.push(run);
      }
      if (!runs.length) return null;
      const good = runs.filter((run) => run.some(useful));
      const cells = r.pick(good.length ? good : runs);
      cells.forEach((c) => taken.add(c));
      room.patrols.push({ cells, phase: r.int(6) });
    } else if (type === 'teleport') {
      const a = take(1), b = take(1, (c) => a.length > 0 && Math.abs(xOf(c) - xOf(a[0])) + Math.abs(yOf(c) - yOf(a[0])) >= 4);
      if (!a.length || !b.length) return null;
      room.teleport = [a[0], b[0]];
    } else if (type === 'lane') {
      const lines = [];
      for (const row of [true, false]) for (let i = 0; i < SIZE; i++) {
        const cells = free.filter((c) => (row ? yOf(c) : xOf(c)) === i);
        if (cells.length >= 6 && cells.every((c) => fromStart[c] > 0)) lines.push({ row, index: i });
      }
      if (!lines.length) return null;
      room.lanes = r.shuffle(lines).slice(0, 2).map((l) => ({ ...l, phase: r.int(4) }));
    } else if (type === 'spikes') room.spikes = take(7).map((cell) => ({ cell, phase: r.int(3) }));
    else if (type === 'crumble') room.crumble = take(6);
    else if (type === 'ice') room.ice = take(9);
    else if (type === 'conveyor') {
      for (const cell of take(6)) {
        // Never point into a wall, at another belt, or straight at the bed.
        const dirs = [0, 1, 2, 3].filter((d) => {
          const n = neighbour(cell, d);
          return n >= 0 && !walls[n] && n !== start && !room.conveyor.some((k) => k.cell === n && (k.dir + 2) % 4 === d);
        });
        if (dirs.length) room.conveyor.push({ cell, dir: r.pick(dirs) });
      }
    }
  }
  return room;
}

function attempt(spec: RoomSpec, seed: number, breaths: number): { room: Room; best: Action[] } | null {
  const room = arrange(spec, seed);
  if (!room) return null;
  const best = new Sim(room).solve();
  if (!best || best.length < 11 || best.filter((a) => a === BREATHE).length < breaths) return null;
  if (spec.rule === 'rush') room.limit = Math.min(NIGHT_STEPS, Math.ceil(best.length * 1.5) + 4);
  return { room, best };
}

/**
 * Builds a room from the menu choices. Always returns a room that has a proven way out.
 * The first tries insist on a room where you must stop and breathe at least twice.
 */
export function build(spec: RoomSpec, seed: number, tries = 30): Built {
  const dropped: Trap[] = [];
  let attempts = 0;
  let current = spec;
  for (;;) {
    for (let i = 0; i < tries; i++) {
      attempts++;
      const got = attempt(current, (seed + Math.imul(i, 7919) + dropped.length * 104729) >>> 0, i < tries * 0.6 ? 2 : 0);
      if (got) return { ...got, spec: current, seed, dropped, attempts };
    }
    if (current.traps.length > 1) {
      dropped.push(current.traps[current.traps.length - 1].type);
      current = { ...current, traps: current.traps.slice(0, -1) };
    } else if (current.layout !== 'open') current = { ...current, layout: 'open' };
    else throw new Error('no beatable room found'); // unreachable in the combination test
  }
}
