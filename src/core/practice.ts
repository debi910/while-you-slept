import { build } from './generate.js';
import { sanitize } from './menu.js';
import { BREATHE, CALM, type Action, type State } from './sim.js';

/** One fixed, easy room that teaches the whole game in 14 moves. Written by us, not by the AI. */
const SPEC = sanitize({
  name: 'Practice Night', theme: 'classroom', layout: 'open', rule: 'none',
  traps: [{ type: 'spikes', label: 'sharp pencils' }],
  worry: { name: 'Exam Worry', body: 'blob', colour: 'plum', eyes: 2, loud: ['You forgot a chapter.', 'Everyone else is ready.'], quiet: ['It is one paper.', 'It can wait until morning.'] },
  show: { title: 'Goat Court', star: 'goat', set: 'city', captions: ['The goat objects.', 'The judge is also a goat.', 'They eat the evidence.'] },
  morning: 'It was one paper, not your whole life.',
});
export const practiceRoom = () => build(SPEC, 837);
/** A route that shows each idea at the right moment: hurry, breathe, TV, bed. */
export const ROUTE: readonly Action[] = [3, 3, 3, 2, 4, 4, 2, 3, 3, 2, 3, 3, 3, 2];

/** What the coach says before each move. */
export function coach(s: State, next: Action): string {
  if (!s.step) return 'You’re the one in the nightcap. Your worry is awake too.';
  if (next === BREATHE) return s.panic > CALM ? 'It’s getting close. Stop and breathe.' : 'Breathe again. A calm worry stands still.';
  if (!s.show) return s.step === 1 ? 'Time only moves when you do.' : s.step < 4 ? 'Hurrying feeds it. It speeds up as you run.' : 'Now reach the TV and put a show on.';
  return s.watching > 4 ? 'It’s hooked on the show. Sneak off to bed.' : 'Keep going, before the show ends.';
}
