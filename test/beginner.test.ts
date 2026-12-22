import { describe, expect, it } from 'vitest';
import { ease, fair, target } from '../src/core/beginner.js';
import { builtin, nightly, STARTERS } from '../src/core/builtin.js';
import { build } from '../src/core/generate.js';
import { Sim } from '../src/core/sim.js';

const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
describe('fair difficulty', () => {
  const specs = STARTERS.slice(0, 10).map((s) => builtin(s.worry));
  it('makes first rooms much kinder than an unchecked room, and later rooms harder', () => {
    const plain = mean(specs.map((s, i) => ease(build(s, 900 + i)))), first = mean(specs.map((s, i) => ease(fair(s, 900 + i, target(0))))), later = mean(specs.map((s, i) => ease(fair(s, 900 + i, target(9)))));
    expect(first).toBeGreaterThan(plain + 0.2); expect(first).toBeGreaterThan(later + 0.2);
  });
  it('gives everyone the same nightly room, and the seed alone rebuilds it', () => {
    for (const [i, n] of nightly('2026-12-29').entries()) {
      const a = fair(n.spec, n.seed, target(i), 8), b = fair(n.spec, n.seed, target(i), 8);
      expect(a.room).toEqual(b.room); expect(build(a.spec, a.seed).room).toEqual(a.room);
      expect(new Sim(a.room).replay(a.best).over).toBe('won');
    }
  });
});
