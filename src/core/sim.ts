import type { Trap } from './menu.js';

/**
 * The rules of a room. Time only moves when the player does something, so a
 * play-through is just a list of actions: easy to solve, replay and verify.
 */
export const SIZE = 9;
export const CELLS = SIZE * SIZE;
export const MAX_PANIC = 9;
export const CALM = 3; // below this, a breath stops the worry completely
export const NIGHT_STEPS = 72; // 1:00 AM to 7:00 AM at five minutes a step
export const PATROL_LENGTH = 4;
export const WATCH_STEPS = 7; // how long the show keeps the worry busy

/** 0 up, 1 right, 2 down, 3 left, 4 breathe */
export type Action = 0 | 1 | 2 | 3 | 4;
export const BREATHE = 4;
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

export interface Room {
  walls: boolean[];
  start: number;
  bed: number;
  tv: number;
  phone: number; // -1 when there is none
  worry: number;
  spikes: { cell: number; phase: number }[];
  crumble: number[];
  ice: number[];
  conveyor: { cell: number; dir: number }[];
  teleport: number[]; // empty or a pair
  lanes: { row: boolean; index: number; phase: number }[];
  patrols: { cells: number[]; phase: number }[];
  mirror: boolean;
  dark: boolean;
  limit: number;
}

export type Cause = Trap | 'worry' | 'dawn';
export interface State {
  pos: number; worry: number; step: number; panic: number; drive: number;
  gone: number; show: boolean; phone: boolean; watching: number;
  over: '' | 'won' | 'lost'; cause: Cause | '';
}
export interface Turn { state: State; path: number[]; bumped: boolean; teleported: boolean; pushed: boolean }

export const xOf = (c: number) => c % SIZE;
export const yOf = (c: number) => Math.floor(c / SIZE);
export const at = (x: number, y: number) => y * SIZE + x;

export function neighbour(c: number, dir: number): number {
  const x = xOf(c) + DX[dir], y = yOf(c) + DY[dir];
  return x < 0 || y < 0 || x >= SIZE || y >= SIZE ? -1 : at(x, y);
}

export function distances(walls: boolean[], from: number): number[] {
  const d = new Array<number>(CELLS).fill(-1);
  d[from] = 0;
  const queue = [from];
  for (let i = 0; i < queue.length; i++) for (let k = 0; k < 4; k++) {
    const n = neighbour(queue[i], k);
    if (n >= 0 && !walls[n] && d[n] < 0) { d[n] = d[queue[i]] + 1; queue.push(n); }
  }
  return d;
}

export const spikesUp = (phase: number, step: number) => (step + phase) % 3 === 0;
export const laneFires = (phase: number, step: number) => (step + phase) % 4 === 0;
export function patrolAt(p: Room['patrols'][number], step: number): number {
  const n = p.cells.length, period = 2 * (n - 1);
  const i = (step + p.phase) % period;
  return p.cells[i < n ? i : period - i];
}

export const begin = (room: Room): State => ({
  pos: room.start, worry: room.worry, step: 0, panic: 0, drive: 0, gone: 0,
  show: false, phone: room.phone < 0, watching: 0, over: '', cause: '',
});

export class Sim {
  private toward = new Map<number, number[]>();
  private ice: Set<number>;
  private belts: Map<number, number>;
  private crumbleBit: Map<number, number>;
  constructor(readonly room: Room) {
    this.ice = new Set(room.ice);
    this.belts = new Map(room.conveyor.map((c) => [c.cell, c.dir]));
    this.crumbleBit = new Map(room.crumble.map((c, i) => [c, 1 << i]));
  }

  private open(cell: number, gone: number) {
    return cell >= 0 && !this.room.walls[cell] && !((this.crumbleBit.get(cell) ?? 0) & gone);
  }

  private chase(from: number, to: number) {
    let d = this.toward.get(to);
    if (!d) this.toward.set(to, (d = distances(this.room.walls, to)));
    for (let k = 0; k < 4; k++) {
      const n = neighbour(from, k);
      if (n >= 0 && d[n] >= 0 && d[n] < d[from]) return n;
    }
    return from;
  }

  turn(s: State, input: Action): Turn {
    const room = this.room, n: State = { ...s }, path = [s.pos];
    let teleported = false, pushed = false;
    if (s.over) return { state: s, path, bumped: true, teleported, pushed };
    const dir = input === BREATHE ? -1 : room.mirror && input % 2 ? 4 - input : input;

    if (dir >= 0) {
      let next = neighbour(s.pos, dir);
      if (!this.open(next, s.gone)) return { state: s, path, bumped: true, teleported, pushed };
      n.gone |= this.crumbleBit.get(s.pos) ?? 0;
      n.pos = next; path.push(next);
      while (this.ice.has(n.pos) && n.pos !== s.worry) {
        next = neighbour(n.pos, dir);
        if (!this.open(next, n.gone)) break;
        n.pos = next; path.push(next);
      }
      const hole = room.teleport.indexOf(n.pos);
      if (hole >= 0) { n.pos = room.teleport[1 - hole]; path.push(n.pos); teleported = true; }
    }
    const belt = this.belts.get(n.pos);
    if (belt !== undefined) {
      const next = neighbour(n.pos, belt);
      if (this.open(next, n.gone)) { n.pos = next; path.push(next); pushed = true; }
    }

    n.step++;
    n.panic += dir >= 0 ? 1 : -2;
    if (!n.show && path.includes(room.tv)) { n.show = true; n.panic -= 4; n.watching = WATCH_STEPS; }
    if (!n.phone && path.includes(room.phone)) n.phone = true;
    if (!n.phone && n.step % 6 === 0) n.panic += 2;
    n.panic = Math.max(0, Math.min(MAX_PANIC, n.panic));

    const lose = (cause: Cause) => { n.over = 'lost'; n.cause = cause; };
    const calm = n.watching > 0;
    if (!calm && path.slice(1).includes(s.worry)) lose('worry');
    else if (n.pos === room.bed && n.show && n.phone) n.over = 'won';
    if (!n.over) {
      if (calm) {
        // With a good show on, the worry drifts to the TV and cannot hurt you.
        n.watching--;
        n.worry = this.chase(n.worry, room.tv);
      } else {
        // Running feeds the worry. Breathing at low panic stops it completely.
        n.drive += dir < 0 ? (n.panic >= CALM ? 1 : 0)
          : 1 + +(n.panic >= CALM) + +(n.panic >= 5) + +(n.panic >= 8);
        if (n.drive >= 3) { n.drive -= 3; n.worry = this.chase(n.worry, n.pos); }
      }
      if (!calm && n.worry === n.pos) lose('worry');
    }
    if (!n.over) {
      if (room.spikes.some((p) => p.cell === n.pos && spikesUp(p.phase, n.step))) lose('spikes');
      else if (room.lanes.some((l) => laneFires(l.phase, n.step) && (l.row ? yOf(n.pos) : xOf(n.pos)) === l.index)) lose('lane');
      else if (room.patrols.some((p) => {
        const now = patrolAt(p, n.step), before = patrolAt(p, s.step);
        return now === n.pos || (before === n.pos && now === s.pos);
      })) lose('patrol');
      else if (n.step >= room.limit) lose('dawn');
    }
    return { state: n, path, bumped: false, teleported, pushed };
  }

  /** Every moving thing repeats within 12 steps, so step % 12 is enough to compare states. */
  private key(s: State) {
    let k = s.pos;
    k = k * CELLS + s.worry; k = k * 4 + s.drive; k = k * 10 + s.panic; k = k * 12 + (s.step % 12);
    k = k * 64 + s.gone; k = k * 2 + +s.show; k = k * 2 + +s.phone;
    return k * 8 + s.watching;
  }

  /**
   * Looks for a short winning list of actions, exploring the most promising
   * states first. The answer is proven to work, but is not always the shortest.
   */
  solve(cap = 20000, from: State = begin(this.room)): Action[] | null {
    const { room } = this, toTv = distances(room.walls, room.tv), toBed = distances(room.walls, room.bed);
    const toPhone = room.phone < 0 ? null : distances(room.walls, room.phone);
    const guess = (s: State) => Math.max(
      s.show ? toBed[s.pos] : toTv[s.pos] + toBed[room.tv],
      s.phone || !toPhone ? 0 : toPhone[s.pos] + toBed[room.phone]);
    interface Node { s: State; parent: Node | null; a: Action; g: number }
    const first = from, seen = new Set([this.key(first)]), buckets: Node[][] = [];
    const push = (n: Node) => (buckets[n.g + guess(n.s)] ??= []).push(n);
    push({ s: first, parent: null, a: BREATHE, g: 0 });
    let opened = 0;
    for (let f = 0; f < buckets.length && opened < cap;) {
      const node = buckets[f]?.pop();
      if (!node) { f++; continue; }
      opened++;
        for (let a = 0; a <= 4; a++) {
          const { state, bumped } = this.turn(node.s, a as Action);
          if (bumped || state.over === 'lost') continue;
          const next: Node = { s: state, parent: node, a: a as Action, g: node.g + 1 };
          if (state.over === 'won') {
            const out: Action[] = [];
            for (let n: Node | null = next; n?.parent; n = n.parent) out.push(n.a);
            return out.reverse();
          }
          const k = this.key(state);
          if (seen.has(k)) continue;
          seen.add(k);
          push(next);
          f = Math.min(f, next.g + guess(state));
        }
    }
    return null;
  }

  replay(actions: readonly Action[]): State {
    let s = begin(this.room);
    for (const a of actions) { s = this.turn(s, a).state; if (s.over) break; }
    return s;
  }
}

/** Steps to clock text, starting at 1:00 AM. */
export function clock(step: number): string {
  const m = 60 + step * 5;
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}
