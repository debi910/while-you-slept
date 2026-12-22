import { sanitize, type RoomSpec } from './menu.js';
import { hash, rng } from './rng.js';

/**
 * The no-AI room builder. It matches words in the worry to a small set of
 * hand-written rooms, so the game still works when no AI provider answers.
 */
interface Kind {
  words: string[]; names: string[]; theme: string; worry: string[]; body: string; colour: string;
  traps: [string, string][]; loud: string[]; quiet: string[]; morning: string;
}
const KINDS: Kind[] = [
  { words: ['exam', 'test', 'study', 'marks', 'grade', 'fail', 'college', 'school', 'assignment', 'syllabus', 'class', 'result', 'homework', 'viva', 'semester'],
    names: ['The Endless Exam Hall', 'Unread Chapters', 'The Blank Answer Sheet'], theme: 'classroom', worry: ['The Examiner', 'Red Pen'], body: 'tower', colour: 'red',
    traps: [['lane', 'flying answer sheets'], ['crumble', 'the syllabus falling away'], ['spikes', 'sharpened pencils'], ['patrol', 'the invigilator']],
    loud: ['You forgot a whole chapter.', 'Everyone else is ready.', 'Your mind will go blank.'], quiet: ['A blank mind usually comes back.', 'It is one paper.', 'You can read one page tomorrow.'], morning: 'It was one paper, not your whole life.' },
  { words: ['present', 'speech', 'talk', 'stage', 'interview', 'speak', 'pitch', 'demo', 'perform', 'judges', 'hackathon', 'audience'],
    names: ['The Silent Audience', 'Stage Lights at 1 AM', 'Slide Forty-One'], theme: 'stage', worry: ['Front Row', 'The Cough'], body: 'spiky', colour: 'gold',
    traps: [['lane', 'thrown questions'], ['ice', 'a slippery stage'], ['patrol', 'the person checking a watch'], ['teleport', 'losing your place']],
    loud: ['They can all see you shaking.', 'You will forget the first line.', 'They are already bored.'], quiet: ['Most people want it to go well.', 'The first line is the hardest one.', 'It lasts a few minutes.'], morning: 'They remember far less of it than you do.' },
  { words: ['money', 'rent', 'loan', 'bill', 'debt', 'fees', 'salary', 'broke', 'emi', 'budget', 'expensive', 'afford', 'cook', 'eat', 'food'],
    names: ['The Kitchen of Bills', 'Three Days to Payday', 'The Empty Fridge'], theme: 'kitchen', worry: ['Final Notice', 'The Meter'], body: 'tower', colour: 'moss',
    traps: [['conveyor', 'money moving out'], ['crumble', 'savings running thin'], ['spikes', 'surprise charges'], ['phone', 'the payment reminder']],
    loud: ['It will not last the month.', 'You should have saved more.', 'One more bill is coming.'], quiet: ['Tonight it cannot be paid.', 'You can list it tomorrow.', 'It is a number, not a verdict.'], morning: 'The number is the same, and you can look at it in daylight.' },
  { words: ['job', 'work', 'boss', 'deadline', 'email', 'office', 'career', 'placement', 'project', 'client', 'meeting', 'intern', 'code', 'bug', 'deploy'],
    names: ['The Inbox Floor', 'Overtime Forever', 'The Meeting About You'], theme: 'office', worry: ['Per My Last Email', 'The Deadline'], body: 'screen', colour: 'blue',
    traps: [['phone', 'one more message from work'], ['conveyor', 'the to-do list that moves'], ['patrol', 'the manager doing rounds'], ['lane', 'urgent emails']],
    loud: ['You sent it with a typo.', 'They noticed you were late.', 'You are falling behind.'], quiet: ['Nobody is reading it now.', 'It can wait until nine.', 'You can ask for help.'], morning: 'It is still just work.' },
  { words: ['friend', 'party', 'awkward', 'said', 'embarrass', 'people', 'text', 'reply', 'seen', 'love', 'crush', 'breakup', 'fight', 'argument', 'lonely', 'wedding', 'relatives'],
    names: ['That Thing You Said', 'Seen at 11:42', 'The Awkward Party'], theme: 'party', worry: ['The Replay', 'Seen'], body: 'cloud', colour: 'plum',
    traps: [['phone', 'waiting for a reply'], ['teleport', 'back to that moment'], ['patrol', 'someone who saw it'], ['ice', 'a slip of the tongue']],
    loud: ['They still talk about it.', 'They are ignoring you.', 'Why did you say that?'], quiet: ['They have their own 1 AM.', 'A late reply is just late.', 'You can say sorry tomorrow.'], morning: 'You are the only one who replayed it.' },
  { words: [],
    names: ['The Room of What Ifs', 'Page After Page', 'The Question Library'], theme: 'library', worry: ['What If', 'The Narrator'], body: 'book', colour: 'teal',
    traps: [['spikes', 'sharp little thoughts'], ['teleport', 'the same thought again'], ['crumble', 'plans coming apart'], ['patrol', 'the part of you keeping watch']],
    loud: ['What if it all goes wrong?', 'You should have done more.', 'You will be tired tomorrow.'], quiet: ['It has not happened.', 'You can start with one thing.', 'Resting still counts.'], morning: 'It looked bigger in the dark.' },
];
const SHOWS = [
  { title: 'Goat Court', star: 'goat', set: 'city', captions: ['The goat objects.', 'The judge is also a goat.', 'They eat the evidence.'] },
  { title: 'Duck Submarine', star: 'duck', set: 'sea', captions: ['The duck forgot how to float.', 'Captain Quack blames the sea.', 'They find a second, wetter sea.'] },
  { title: 'Snail Grand Prix', star: 'snail', set: 'desert', captions: ['Lap one began on Tuesday.', 'A leaf overtakes everyone.', 'The crowd has moved house.'] },
  { title: 'Robot Learns to Toast', star: 'robot', set: 'kitchen', captions: ['The robot asks the bread for consent.', 'The bread is thinking about it.', 'The toaster wants a lawyer.'] },
  { title: 'Octopus Hand Models', star: 'octopus', set: 'sea', captions: ['Eight gloves, one contract.', 'Arm five has its own agent.', 'The rival is a mitten.'] },
  { title: 'Cake in Space', star: 'cake', set: 'space', captions: ['Nobody packed a fork.', 'The moon is not cheese. Awkward.', 'Ground control wants a slice.'] },
  { title: 'The Duck Who Sold Hats', star: 'duck', set: 'meadow', captions: ['Every hat is a smaller duck.', 'Business is flapping.', 'A horse asks for a refund.'] },
  { title: 'Midnight Snail Detective', star: 'snail', set: 'city', captions: ['He will reach the scene by Friday.', 'The clue was lettuce.', 'He ate the clue.'] },
];
const LAYOUT = ['open', 'corridors', 'islands', 'spiral', 'cross', 'split'];

export function builtin(worry: string, salt = 0): RoomSpec {
  const lower = worry.toLowerCase(), tokens = lower.split(/[^a-z]+/);
  let best = KINDS[KINDS.length - 1], score = 0, found = '';
  for (const k of KINDS) {
    const hits = k.words.filter((w) => tokens.some((t) => t === w || (w.length > 3 && t.startsWith(w))));
    const weight = hits.join('').length; // longer words say more
    if (weight > score) { best = k; score = weight; found = tokens.find((t) => t.startsWith(hits[0])) ?? ''; }
  }
  const r = rng(hash(lower) + salt), traps = r.shuffle(best.traps).slice(0, 2 + r.int(2));
  const dark = /\b(dark|unknown|future|alone)\b/.exec(lower), soon = /\b(late|time|deadline|tomorrow|soon|tonight)\b/.exec(lower);
  const rule = dark ? 'dark' : soon ? 'rush' : r.pick(['none', 'none', 'mirror', 'dark', 'rush']);
  return sanitize({
    name: r.pick(best.names), theme: best.theme, layout: r.pick(LAYOUT), rule, ruleBecause: (dark ?? soon)?.[0] ?? '',
    traps: traps.map(([type, label]) => ({ type, label, because: found })),
    worry: { name: r.pick(best.worry), body: best.body, colour: best.colour, eyes: 1 + r.int(3), loud: best.loud, quiet: best.quiet },
    show: r.pick(SHOWS), morning: best.morning,
  });
}

/** Picked so the starter rooms run from easy to hard for a new player (see beginner.ts). */
const SEEDS = [4396, 6614, 8129, 9385, 11677, 13229, 14337, 16481, 18440, 20251, 21618, 23096, 24944, 26459, 28122, 30229, 32114, 33703, 34774, 36474];

/** Rooms written by us, clearly labelled as ours in the game. They fill the map before players do. */
export const STARTERS: { worry: string; seed: number }[] = [
  'I have an exam and I have not opened the last chapter', 'Tomorrow I present and I will forget my first line', 'Rent is due and my account is almost empty',
  'My boss said we need to talk', 'I replayed that awkward thing I said at the party', 'What if I picked the wrong path',
  'My friend saw my text and did not reply', 'The deadline moved and I am already behind', 'The interview is at nine and I cannot sleep',
  'My results come out this week', 'One more bill came today', 'I pushed code with a bug before leaving', 'Nobody will come to my talk', 'I said no and now I feel guilty',
  'I am not as far as my classmates', 'Placement season starts and I am not ready', 'I had a fight with my best friend', 'The future is one big dark question',
  'The fridge is empty until payday', 'The demo will break in front of the judges',
].map((worry, i) => ({ worry, seed: SEEDS[i] }));

export const dayKey = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(d);

/** The same five rooms for everybody on the same date. */
export function nightly(day: string) {
  const r = rng(hash('night:' + day));
  return r.shuffle(STARTERS).slice(0, 5).map((s, i) => ({ spec: builtin(s.worry, hash(day) + i), seed: hash(day + i) % 1000000, worry: s.worry }));
}

/** Words that mean the player needs a person, not a game. Deliberately broad. */
const CARE = /\b(suicid\w*|kill(ing)? (myself|me)|end(ing)? (it all|my life)|self[- ]?harm\w*|hurt(ing)? myself|cut(ting)? myself|want to die|wanna die|don'?t want to (live|be alive|wake up)|better off (dead|without me)|no reason to live|abus(e|ed|ing)|rape\w*|overdos\w*)\b/i;
export const needsCare = (text: string) => CARE.test(text);
