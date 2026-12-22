import { expect, it } from 'vitest';
import { coach, practiceRoom, ROUTE } from '../src/core/practice.js';
import { begin, Sim } from '../src/core/sim.js';

it('the practice route reaches bed, and the coach always has something to say', () => {
  const sim = new Sim(practiceRoom().room); let s = begin(sim.room);
  for (const a of ROUTE) { expect(coach(s, a).length).toBeGreaterThan(10); s = sim.turn(s, a).state; }
  expect(s.over).toBe('won'); expect(s.step).toBe(ROUTE.length);
});
