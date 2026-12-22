import type { Trap } from './menu.js';

/**
 * The rules of a room. Time only moves when the player does something, so a
 * play-through is just a list of actions: easy to solve, replay and verify.
 */
export const SIZE = 9;
export const CELLS = SIZE * SIZE;
export const MAX_PANIC = 9;
export const NIGHT_STEPS = 72; // 1:00 AM to 7:00 AM at five minutes a step
export const PATROL_LENGTH = 4;

/** 0 up, 1 right, 2 down, 3 left, 4 breathe */
export type Action = 0 | 1 | 2 | 3 | 4;
export const BREATHE = 4;
export const DX = [0, 1, 0, -1] as const;
export const DY = [-1, 0, 1, 0] as const;

export interface Room {
  walls: boolean[];
  start: number;
  bed: number;
  note: number;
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
  gone: number; note: boolean; phone: boolean; stun: number;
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
  note: false, phone: room.phone < 0, stun: 0, over: '', cause: '',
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
    if (!n.note && path.includes(room.note)) { n.note = true; n.panic -= 4; n.stun = 3; }
    if (!n.phone && path.includes(room.phone)) n.phone = true;
    if (!n.phone && n.step % 6 === 0) n.panic += 2;
    n.panic = Math.max(0, Math.min(MAX_PANIC, n.panic));

    const lose = (cause: Cause) => { n.over = 'lost'; n.cause = cause; };
    if (path.slice(1).includes(s.worry)) lose('worry');
    else if (n.pos === room.bed && n.note && n.phone) n.over = 'won';
    if (!n.over) {
      if (n.stun > 0) n.stun--;
      else {
        // Running feeds the worry. Breathing at low panic stops it completely.
        n.drive += dir < 0 ? (n.panic >= 4 ? 1 : 0)
          : 1 + +(n.panic >= 3) + +(n.panic >= 6) + +(n.panic >= 9);
        if (n.drive >= 4) { n.drive -= 4; n.worry = this.chase(n.worry, n.pos); }
      }
      if (n.worry === n.pos) lose('worry');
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
    k = k * 64 + s.gone; k = k * 2 + +s.note; k = k * 2 + +s.phone;
    return k * 4 + s.stun;
  }

  /** Breadth-first search for the shortest winning list of actions. */
  solve(cap = 60000): Action[] | null {
    const first = begin(this.room);
    const seen = new Set([this.key(first)]);
    const nodes: { s: State; parent: number; a: Action }[] = [{ s: first, parent: -1, a: 4 }];
    for (let i = 0; i < nodes.length && nodes.length < cap; i++) {
      for (let a = 0 as Action; a <= 4; a++) {
        const { state, bumped } = this.turn(nodes[i].s, a as Action);
        if (bumped || state.over === 'lost') continue;
        if (state.over === 'won') {
          const out: Action[] = [a as Action];
          for (let p = i; nodes[p].parent >= 0; p = nodes[p].parent) out.push(nodes[p].a);
          return out.reverse();
        }
        const k = this.key(state);
        if (!seen.has(k)) { seen.add(k); nodes.push({ s: state, parent: i, a: a as Action }); }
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
