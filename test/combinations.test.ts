import { appendFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { build } from '../src/core/generate.js';
import { allCombinations, LAYOUTS, sanitize } from '../src/core/menu.js';
import { BREATHE, Sim } from '../src/core/sim.js';

// `npm run test:rooms` takes five seeds of everything; the normal run takes one.
// LAYOUT=spiral limits a run to one layout, so layouts can run side by side.
const seeds = process.env.ROOMS === 'all' ? [1, 2, 3, 4, 5] : [1];
const combos = allCombinations();
const layouts = LAYOUTS.filter((l) => !process.env.LAYOUT || process.env.LAYOUT === l);

for (const layout of layouts) {
  it(`${layout}: every allowed trap combination has a way out`, () => {
    let rooms = 0, repaired = 0, tries = 0, length = 0, breaths = 0;
    for (const { traps, rule } of combos) for (const seed of seeds) {
      const spec = sanitize({ layout, rule, traps: traps.map((type) => ({ type })) });
      expect(spec.traps.map((t) => t.type)).toEqual(traps);
      const b = build(spec, seed * 1000 + rooms);
      const end = new Sim(b.room).replay(b.best);
      expect(end.over).toBe('won');
      expect(b.best.length).toBeLessThan(b.room.limit);
      rooms++; tries += b.attempts; length += b.best.length; breaths += b.best.filter((a) => a === BREATHE).length;
      if (b.dropped.length || b.spec.layout !== layout) repaired++;
    }
    const line = `${layout}: ${rooms} rooms, ${repaired} had to be simplified, ${(tries / rooms).toFixed(1)} tries, ${(length / rooms).toFixed(1)} steps and ${(breaths / rooms).toFixed(1)} breaths on average`;
    if (process.env.REPORT) appendFileSync(process.env.REPORT, line + '\n');
  }, 600000);
}
