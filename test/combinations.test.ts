import { expect, it } from 'vitest';
import { build } from '../src/core/generate.js';
import { allCombinations, LAYOUTS, sanitize } from '../src/core/menu.js';
import { Sim } from '../src/core/sim.js';

// `npm run test:rooms` covers everything; the normal run takes one seed of each.
const seeds = process.env.ROOMS === 'all' ? [1, 2, 3, 4, 5] : [1];
const combos = allCombinations();

for (const layout of LAYOUTS) {
  it(`${layout}: every allowed trap combination has a way out`, () => {
    let rooms = 0, repaired = 0, tries = 0, length = 0;
    for (const { traps, rule } of combos) for (const seed of seeds) {
      const spec = sanitize({ layout, rule, traps: traps.map((type) => ({ type })) });
      expect(spec.traps.map((t) => t.type)).toEqual(traps);
      const b = build(spec, seed * 1000 + rooms);
      const end = new Sim(b.room).replay(b.best);
      expect(end.over).toBe('won');
      expect(b.best.length).toBeLessThan(b.room.limit);
      rooms++; tries += b.attempts; length += b.best.length;
      if (b.dropped.length || b.spec.layout !== layout) repaired++;
    }
    console.log(`${layout}: ${rooms} rooms, ${repaired} needed a trap removed, ${(tries / rooms).toFixed(2)} tries, ${(length / rooms).toFixed(1)} steps on average`);
  }, 600000);
}
