import { describe, expect, it } from 'vitest';
import { sanitize } from '../src/core/menu.js';
import { begin, BREATHE, CELLS, CALM, clock, NIGHT_STEPS, Sim, WATCH_STEPS, at, type Action, type Room } from '../src/core/sim.js';

const room = (extra: Partial<Room> = {}): Room => ({
  walls: new Array(CELLS).fill(false), start: at(4, 8), bed: at(4, 0), tv: at(0, 8), phone: -1, worry: at(8, 0),
  spikes: [], crumble: [], ice: [], conveyor: [], teleport: [], lanes: [], patrols: [], mirror: false, dark: false,
  limit: NIGHT_STEPS, ...extra,
});
const run = (r: Room, actions: Action[]) => new Sim(r).replay(actions);

describe('the worry', () => {
  it('stands still while you breathe calmly', () => {
    expect(run(room(), Array(10).fill(BREATHE)).worry).toBe(at(8, 0));
  });
  it('runs as fast as you once you panic', () => {
    const s = run(room(), [0, 0, 0, 0, 0, 0, 0]);
    expect(s.panic).toBeGreaterThan(CALM);
    expect(s.worry).not.toBe(at(8, 0));
  });
  it('watches the show and cannot hurt you while it does', () => {
    const r = room({ tv: at(3, 8), worry: at(2, 8) });
    const s = new Sim(r).turn(begin(r), 3).state;
    expect(s.show).toBe(true);
    expect(s.watching).toBe(WATCH_STEPS - 1);
    expect(new Sim(r).turn(s, 3).state.over).toBe('');
  });
});

describe('traps', () => {
  it('bed only works after the show is on', () => {
    const r = room({ start: at(4, 1), worry: at(8, 8) });
    expect(new Sim(r).turn(begin(r), 0).state.over).toBe('');
  });
  it('ice slides until something stops you', () => {
    const r = room({ ice: [at(4, 7), at(4, 6), at(4, 5)] });
    expect(new Sim(r).turn(begin(r), 0).state.pos).toBe(at(4, 4));
  });
  it('crumbled floor cannot be used again', () => {
    const r = room({ crumble: [at(4, 7)] }), sim = new Sim(r);
    const s = sim.replay([0, 0]);
    expect(sim.turn(s, 2).bumped).toBe(true);
  });
  it('mirror swaps left and right only', () => {
    const r = room({ mirror: true }), sim = new Sim(r);
    expect(sim.turn(begin(r), 1).state.pos).toBe(at(3, 8));
    expect(sim.turn(begin(r), 0).state.pos).toBe(at(4, 7));
  });
  it('bumping a wall costs no time', () => {
    const r = room();
    expect(new Sim(r).turn(begin(r), 2).state.step).toBe(0);
  });
  it('the night ends at 7:00', () => {
    expect(clock(NIGHT_STEPS)).toBe('7:00');
    expect(run(room({ walls: room().walls }), Array(80).fill(BREATHE)).cause).toBe('dawn');
  });
});

describe('menu', () => {
  it('turns nonsense into a legal room', () => {
    for (const junk of [null, 'hi', 7, [], { traps: 'x' }, { traps: [{ type: 'laser' }, { type: '__proto__' }] }])
      expect(sanitize(junk).traps.length).toBeGreaterThan(0);
  });
  it('removes banned pairs and markup', () => {
    const s = sanitize({ name: '<b>x</b>', traps: [{ type: 'ice' }, { type: 'conveyor' }], rule: 'dark' });
    expect(s.traps.map((t) => t.type)).toEqual(['ice']);
    expect(s.name).not.toMatch(/[<>]/);
  });
});
