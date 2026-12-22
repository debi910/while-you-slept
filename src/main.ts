import '@fontsource/bagel-fat-one/latin-400.css';
import '@fontsource/figtree/latin-500.css';
import '@fontsource/figtree/latin-700.css';
import './ui/style.css';
import * as T from 'three';
import { isMuted, sound, toggleMute, wake } from './audio.js';
import { fair, target } from './core/beginner.js';
import { build, type Built } from './core/generate.js';
import { builtin, dayKey, needsCare, nightly } from './core/builtin.js';
import { coach, practiceRoom, ROUTE } from './core/practice.js';
import { hash } from './core/rng.js';
import { RULES } from './core/menu.js';
import { BREATHE, CALM, clock, neighbour, SIZE, WATCH_STEPS, at, type Action, type Cause } from './core/sim.js';
import * as net from './net.js';
import { PALETTES } from './render/kit.js';
import { Neighbourhood, type House } from './render/neighbourhood.js';
import { HALF, RoomView, TIMES } from './render/room.js';
import { Stage } from './render/stage.js';

type Mode = 'home' | 'building' | 'ready' | 'play' | 'after' | 'world' | 'panel';
interface Session { built: Built; kind: 'own' | 'visit' | 'night' | 'link' | 'practice' | 'demo'; roomId: string; worry: string; tries: number; best: number; left: boolean }

const ui = document.getElementById('ui')!, live = document.getElementById('live')!, panicEl = document.getElementById('panic')!;
const stage = new Stage(document.getElementById('view') as HTMLCanvasElement);
let mode: Mode = 'home', view: RoomView | null = null, town: Neighbourhood | null = null, session: Session | null = null;
let queued: Action | null = null, held: Action | null = null, heldFor = 0, freeze = 0, after = 0, talk = 0;
let night: { day: string; index: number; steps: number[] } | null = null;
let events: { at: number; run: () => void }[] = [];

/** Builds DOM from text safely: player and AI words never pass through innerHTML. */
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids); return e;
}
function button(label: string, cls: string, run: () => void) { const b = el('button', cls, label); b.type = 'button'; b.addEventListener('click', () => { wake(); sound.tap(); run(); }); return b; }
const clear = () => ui.replaceChildren();
const say = (t: string) => { live.textContent = t; };
function toast(t: string) { const n = el('div', 'paper toast in', t); ui.append(n); say(t); setTimeout(() => n.remove(), 3200); }
const hours = (steps: number) => { const m = Math.max(0, 360 - steps * 5), h = Math.floor(m / 60), r = m % 60; return h ? `${h} h${r ? ` ${r} min` : ''}` : `${r} min`; };
const LOST: Record<Cause, string> = {
  worry: 'The worry caught you.', spikes: 'You stepped on a sharp thought.', lane: 'It hit you mid-step.', patrol: 'You walked into the guard.', dawn: 'The alarm went off.',
  crumble: '', conveyor: '', teleport: '', phone: '', ice: '',
};

function swap(built: Built, intro: boolean) {
  view?.dispose(); town?.show(false);
  view = new RoomView(built, stage, intro); stage.scene.add(view.group);
  stage.sky(PALETTES[built.spec.theme].sky);
}
function frame(kind: 'room' | 'side' | 'build') {
  const wide = innerWidth > 720;
  stage.aim.set(0, kind === 'room' ? 0.75 : 0.5, 0);
  stage.aimZoom = stage.fitRoom() * (kind === 'room' ? 1 : wide ? 1.12 : kind === 'side' ? 1.3 : 1.05);
  stage.aimShift = kind === 'side' ? (wide ? { x: 0.36, y: 0 } : { x: 0, y: -0.54 }) : kind === 'build' ? { x: 0, y: wide ? 0.06 : 0.05 } : { x: wide ? -0.07 : 0, y: wide ? 0 : -0.05 };
}
const tools = () => {
  const t = el('div', 'tools'), m = button(isMuted() ? 'Sound on' : 'Mute', 'quiet', () => { m.textContent = toggleMute() ? 'Sound on' : 'Mute'; }); t.append(m); return t;
};

/* ---------- First visit ---------- */
function intro() {
  mode = 'panel'; events = []; clear(); net.store.write('welcomed', 1);
  const pic = (src: string, alt: string) => { const i = el('img'); i.src = src; i.alt = alt; return i; };
  const card = (n: number, art: HTMLElement, title: string, text: string) => el('li', 'paper step in', el('div', 'art', art), el('div', 'words', el('b', '', `${n}. ${title}`), el('span', '', text)));
  const list = el('ol', 'steps',
    card(1, el('div', 'typed', 'I have an ', el('mark', '', 'exam'), ' and I ', el('mark', '', 'forgot'), ' a chapter'), 'Type your worry', 'One line about what’s keeping you up.'),
    card(2, pic('./how-room.jpg', 'A toy classroom at night with spikes and a small purple creature'), 'It becomes a monster', 'AI builds a room from your words, and your worry chases you.'),
    card(3, pic('./how-tv.jpg', 'The creature sitting in front of a red TV'), 'Distract it, get to bed', 'Put a show on the TV, then sneak to bed while it watches.'),
    card(4, pic('./how-map.jpg', 'Many small rooms stitched together'), 'Others face it', 'Leave your room on the map, and see who got through.'));
  [...list.children].forEach((c, i) => { (c as HTMLElement).style.animationDelay = `${0.1 + i * 0.14}s`; });
  ui.append(el('div', 'intro', el('h1', '', 'While You Slept'), el('p', '', 'A sneaking game where the monster is your own worry.'), list,
    el('div', 'row', button('Try the practice room', 'btn', () => practice(false)), button('Watch a quick demo', 'btn lamp', () => practice(true)), button('Skip, build my own', 'quiet', home))), tools());
}
/** The same small room, either coached or playing itself. */
function practice(auto: boolean) {
  session = { built: practiceRoom(), kind: auto ? 'demo' : 'practice', roomId: '', worry: '', tries: 0, best: 0, left: true };
  night = null; swap(session.built, true); view!.age = TIMES.furniture; route = []; wait = 2.2; play();
}
let route: Action[] = [], wait = 0;
/** The coach follows the planned route. If you wander off it, the way-out checker finds a new one. */
function advice(): Action | null {
  if (!view) return null;
  const s = view.state; if (s.step < ROUTE.length && route.length === s.step && route.every((a, i) => a === ROUTE[i])) return ROUTE[s.step];
  return view.sim.solve(20000, s)?.[0] ?? null;
}
function guide() {
  if (!hud || !view || !session || view.state.over) return;
  const auto = session.kind === 'demo', next = advice(), touch = matchMedia('(pointer: coarse)').matches; hud.tip.hidden = false; hud.tip.classList.add('coach');
  if (next === null) { hud.tip.replaceChildren(touch ? 'No way out from here. Leave and try again.' : 'No way out from here. Press R to start again.'); return; }
  view.point(next === BREATHE ? view.state.pos : neighbour(view.state.pos, next));
  const press = next === BREATHE ? (touch ? 'Tap Breathe' : 'Press Space') : `${touch ? 'Swipe' : 'Press'} ${touch ? ['up', 'right', 'down', 'left'][next] : ['↑', '→', '↓', '←'][next]}`;
  hud.tip.replaceChildren(el('span', '', coach(view.state, next)), ...(auto ? [] : [el('b', '', press)])); say(hud.tip.textContent ?? '');
}
function practiceDone() {
  if (!session) return;
  const auto = session.kind === 'demo'; mode = 'panel'; clear(); frame('side'); panicEl.style.opacity = '0';
  ui.append(el('div', 'paper note in', el('h2', '', auto ? 'That’s one night' : 'You got to bed'), el('p', '', auto ? 'Breathe when it gets close, put a show on, then get to bed. Your turn.' : 'That’s the whole game. Now type what’s really on your mind, and AI will build that room.'),
    el('div', 'row', auto ? button('Try the practice room', 'btn', () => practice(false)) : button('Build my own', 'btn', home), auto ? button('Build my own', 'btn lamp', home) : button('Play tonight’s five', 'btn lamp', startNight)),
    button('See the steps again', 'quiet', intro)), tools());
}

/* ---------- Home ---------- */
const HINTS = ['I have an exam tomorrow', 'My boss said we need to talk', 'I said something awkward', 'The demo will break in front of the judges', 'Rent is due on Friday'];
function home() {
  mode = 'home'; session = null; night = null; events = []; panicEl.style.opacity = '0'; clear();
  history.replaceState(null, '', location.pathname);
  const today = nightly(dayKey())[0]; swap(build(today.spec, today.seed), false); frame('side');
  const input = el('input'); input.maxLength = 160; input.placeholder = HINTS[Math.floor(Math.random() * HINTS.length)]; input.setAttribute('aria-label', 'What is keeping you up tonight?'); input.autocomplete = 'off';
  const form = el('form', 'paper ask', input); const go = el('button', 'btn', 'Build it'); go.type = 'submit'; form.append(go);
  form.addEventListener('submit', (e) => { e.preventDefault(); wake(); const w = input.value.trim() || input.placeholder; void create(w); });
  const done = net.store.read<Record<string, number>>('nights', {})[dayKey()];
  const box = el('div', 'home in', el('h1', '', 'While You Slept'), el('p', '', net.online ? 'What’s keeping you up tonight? AI turns it into a monster. Distract it with a TV show, then sneak to bed.' : `What’s keeping you up? ${net.noAI ? 'Your' : 'AI turns your'} worry ${net.noAI ? 'becomes' : 'into'} a room. Get past it and get to bed.`), form,
    el('p', 'try', 'Or try: ', ...HINTS.slice(0, 3).map((h) => button(h, 'quiet', () => void create(h)))),
    el('div', 'row', button(done ? 'Replay tonight’s five' : 'Play tonight’s five', 'btn lamp', startNight), button('Walk the neighbourhood', 'quiet', () => void world()), button('How to play', 'quiet', intro)),
    el('small', '', net.noAI ? 'This backup copy has no live AI. A keyword builder makes the rooms, and your words stay on your device.' : 'Your exact words go to an AI provider to build the room. Other players never see them.'));
  ui.append(box, tools());
}

/* ---------- Building ---------- */
async function create(worry: string, salt = 0) {
  if (needsCare(worry)) return care();
  mode = 'building'; events = []; clear(); night = null;
  if (view) view.group.visible = false;
  const line = el('div', 'big'), paper = el('div', 'paper sentence wait in', el('p', '', 'Tonight’s worry'), line); line.textContent = worry;
  const status = el('div', 'status', el('h2', '', 'Reading your worry'), el('p', '', `${net.noAI ? 'The builder' : 'The AI'} is choosing the room, the traps and what chases you.`));
  ui.append(paper, status, tools()); frame('build');
  const made = await net.design(worry);
  if (mode !== 'building') return;
  if (made.care) return care();
  await new Promise((r) => setTimeout(r, 30));
  const built = fair(made.spec, (hash(worry) + salt * 977 + Math.floor(Math.random() * 1e6)) >>> 0, target(net.store.read('learned', 0)), 12, 400);
  session = { built, kind: 'own', roomId: '', worry, tries: 0, best: 0, left: false };
  swap(built, true); frame('build'); paper.classList.remove('wait');
  const spec = built.spec, marks = highlight(line, worry, [...spec.traps.map((t) => t.because), spec.ruleBecause]);
  const picks = el('div', 'picks'); ui.append(picks);
  const pick = (title: string, sub: string, quote: string) => { picks.append(el('div', 'paper pick in', el('b', '', title), el('span', '', sub))); marks.get(quote.toLowerCase())?.classList.add('lit'); sound.land(); if (!stage.calm) stage.shake = 0.35; };
  const head = status.querySelector('h2')!, sub = status.querySelector('p')!;
  head.textContent = spec.name; sub.textContent = made.live ? `Chosen just now by ${made.by}.` : net.noAI ? 'Chosen by the built-in keyword builder.' : 'Chosen by the built-in builder. The live AI did not answer.';
  let t = TIMES.traps;
  spec.traps.forEach((x) => { const label = x.label; events.push({ at: t + 0.4, run: () => pick(cap(label), x.because ? `because you said “${x.because}”` : 'added by the builder', x.because) }); t += TIMES.gap; });
  if (spec.rule !== 'none') { events.push({ at: t + 0.4, run: () => pick(cap(RULES[spec.rule].plain), spec.ruleBecause ? `because you said “${spec.ruleBecause}”` : 'the rule of this room', spec.ruleBecause) }); t += TIMES.gap; }
  events.push({ at: t + 0.3, run: () => { pick(spec.worry.name, 'This is what chases you', ''); picks.append(el('div', 'paper pick tv in', el('b', '', spec.show.title), el('span', '', 'A show to distract it, on the TV'))); } });
  events.push({ at: view!.introEnds + 0.3, run: () => { sub.textContent = `Tried ${built.attempts} ${built.attempts === 1 ? 'arrangement' : 'arrangements'} and found a way to bed in ${built.best.length} steps. Now you find one.`; status.append(startRow()); picks.classList.add('done'); mode = 'ready'; } });
}
const startRow = () => { const r = el('div', 'row', button('Start', 'btn', play)); r.style.marginTop = '14px'; return r; };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Marks the exact words the AI reacted to, and returns them so they can light up one by one. */
function highlight(line: HTMLElement, worry: string, quotes: string[]) {
  const map = new Map<string, HTMLElement>(), spans: [number, number, string][] = [], low = worry.toLowerCase();
  for (const q of quotes) { const k = q.toLowerCase(), i = k ? low.indexOf(k) : -1; if (i >= 0 && !spans.some(([a, b]) => i < b && i + k.length > a)) spans.push([i, i + k.length, k]); }
  spans.sort((a, b) => a[0] - b[0]); let at = 0; line.replaceChildren();
  for (const [a, b, k] of spans) { line.append(worry.slice(at, a)); const m = el('mark', '', worry.slice(a, b)); map.set(k, m); line.append(m); at = b; }
  line.append(worry.slice(at)); return map;
}
function care() {
  mode = 'panel'; clear(); if (view) view.group.visible = true; frame('side');
  const a = (label: string, href: string) => { const x = el('a', 'btn', label); x.href = href; if (href.startsWith('http')) { x.target = '_blank'; x.rel = 'noopener'; } return x; };
  ui.append(el('div', 'paper note in', el('h2', '', 'This one isn’t a game'), el('p', '', 'That sounds really heavy, and you deserve a person to talk to, not a room to run through. If you are in danger right now, please call your local emergency number.'),
    el('div', 'row', a('Find a free helpline', 'https://findahelpline.com'), a('In India: 14416', 'tel:14416')), el('p', 'dim', 'Tele MANAS (14416) is the Indian government’s free mental health line. We did not save what you typed.'), button('Back', 'quiet', home)));
}

/* ---------- Playing ---------- */
let hud: { goal: HTMLElement; clock: HTMLElement; tries: HTMLElement; bubble: HTMLElement; tip: HTMLElement; show: HTMLElement } | null = null;
function play() {
  if (!session || !view) return;
  events = []; clear(); route = []; mode = 'play'; queued = held = null; after = 0; session.tries++;
  if (view.state.step) view.reset();
  view.age = Math.max(view.age, view.introEnds + 1); frame('room');
  const goal = el('p', 'goal'), c = el('div', 'big'), tries = el('p'), bubble = el('div', 'say'), tip = el('div', 'paper tip'); bubble.style.opacity = '0'; tip.hidden = true;
  const show = el('div', 'onair', view.screen, el('b', '', session.built.spec.show.title), el('span')); show.hidden = true;
  const key = (k: string, t: string) => el('span', '', el('kbd', '', k), t);
  ui.append(el('div', 'top', el('h1', '', session.built.spec.name), goal), el('div', 'clock', c, tries),
    el('div', 'keys', key('Arrows', 'move'), key('Space', 'breathe'), key('R', 'restart'), key('H', 'hint'), key('Esc', 'leave')), bubble, tip, show, ...(session.kind === 'demo' ? [button('Let me try', 'btn lamp takeover', () => practice(false))] : []), button('Breathe', 'btn lamp breathe', () => act(BREATHE)), button('Hint', 'quiet hint', hint), button('Leave', 'quiet leave', home));
  hud = { goal, clock: c, tries, bubble, tip, show }; refresh();
}
function refresh() {
  if (!hud || !view || !session) return;
  const s = view.state;
  hud.goal.replaceChildren(...(!s.show ? ['Reach the TV and ', el('b', '', 'put a show on'), '.'] : !s.phone ? ['Now ', el('b', '', 'put the phone away'), '.'] : ['It’s watching. ', el('b', '', 'Get to bed'), '.']));
  hud.clock.textContent = clock(s.step);
  const left = view.built.room.limit - s.step;
  hud.tries.textContent = left <= 10 ? `Alarm in ${left} steps` : `Try ${session.tries}${session.best ? `. Best ${clock(session.best)}` : ''}`;
  panicEl.style.opacity = String(Math.max(0, (s.panic - 2) / 9)); document.title = `${clock(s.step)} · While You Slept`;
  const learned = net.store.read('learned', 0);
  let tip = '';
  if (learned < 2 && !s.over) tip = s.step === 0 ? 'Move with the arrow keys, or swipe. Time only passes when you do.' : s.panic >= 4 && !s.watching ? 'Running feeds it. Stop and breathe: Space, or tap.' : '';
  if (!tip && !s.step && session.tries > 3) tip = matchMedia('(pointer: coarse)').matches ? 'Stuck? Hint shows your next step.' : 'Stuck? H shows your next step.';
  hud.tip.hidden = !tip; hud.tip.textContent = tip;
  if (session.kind === 'practice' || session.kind === 'demo') guide();
  const { captions } = session.built.spec.show; hud.show.hidden = !s.watching;
  if (s.watching) hud.show.querySelector('span')!.textContent = captions[Math.min(captions.length - 1, Math.floor((WATCH_STEPS - 1 - s.watching) / 2))];
}
/** Asks the way-out checker for the next good move from exactly where you are. */
function hint() {
  if (mode !== 'play' || !view || !hud || !session) return;
  const way = view.sim.solve(20000, view.state); hud.tip.hidden = false;
  if (!way) { hud.tip.textContent = 'No way out from here any more. R starts again.'; return; }
  const a = way[0], dir = view.built.room.mirror && a !== BREATHE && a % 2 ? 4 - a : a;
  hud.tip.textContent = a === BREATHE ? 'Breathe now.' : 'Step on the ring.'; view.point(a === BREATHE ? view.state.pos : neighbour(view.state.pos, dir));
}
function act(a: Action) {
  if (mode === 'ready') { play(); return; }
  if (mode !== 'play' || !view || !session) return;
  if (view.busy || freeze > 0) { queued = a; return; }
  view.point(-1); const before = view.state, t = view.play(a), s = t.state;
  if (t.bumped) { sound.bump(); if (session.kind === 'practice') guide(); return; }
  route.push(a);
  if (a === BREATHE) sound.breathe(); else sound.step(s.panic);
  if (!before.show && s.show) { sound.show(); say('A show is on. The worry is watching.'); }
  if (!before.phone && s.phone) sound.phone();
  if (!s.phone && s.step % 6 === 0) sound.buzz();
  const w = session.built.spec.worry, bubble = hud?.bubble;
  if (bubble && !s.over) {
    const speak = (text: string, cls: string) => { bubble.className = `say ${cls}`; bubble.textContent = text; bubble.style.opacity = '1'; talk = 1.9; };
    if (before.panic < 5 && s.panic >= 5) speak(w.loud[Math.floor(Math.random() * w.loud.length)], 'loud');
    else if (before.panic >= CALM && s.panic < CALM && !s.watching) speak(w.quiet[Math.floor(Math.random() * w.quiet.length)], 'calm');
    else if (!before.show && s.show) bubble.style.opacity = '0';
    else if (before.watching && !s.watching) speak('Wait. Where did you go?', 'loud');
  }
  if (s.over) finish(s.over === 'won'); refresh();
}
function finish(won: boolean) {
  if (!session || !view) return;
  const s = view.state; mode = 'after'; after = won ? 1.25 : 0.62; queued = held = null; freeze = won ? 0 : 0.07;
  if (won) { sound.win(); if (session.kind !== 'practice' && session.kind !== 'demo') net.store.write('learned', net.store.read('learned', 0) + 1); stage.aimZoom *= 0.82; stage.aim.copy(new T.Vector3((view.built.room.bed % SIZE) - HALF, 0.4, Math.floor(view.built.room.bed / SIZE) - HALF)).multiplyScalar(0.6); }
  else { sound.lose(); stage.shake = 0.8; if (hud) { hud.tip.hidden = false; hud.tip.textContent = LOST[s.cause as Cause] || 'Not tonight.'; say(hud.tip.textContent); } }
  if (session.roomId) net.record(session.roomId, won, s.step, s.cause);
}
function wonPanel() {
  if (!session || !view) return;
  if (session.kind === 'practice' || session.kind === 'demo') return practiceDone();
  const steps = view.state.step, old = session.best, par = session.built.best.length, spec = session.built.spec;
  session.best = old ? Math.min(old, steps) : steps; panicEl.style.opacity = '0';
  if (night) return nightNext(steps);
  mode = 'panel'; clear(); frame('side');
  const beat = steps < par ? 'You beat the checker’s own route.' : steps === par ? 'That matches the checker’s route.' : `The checker found a way that gets you there by ${clock(par)}.`;
  const row = el('div', 'row'), note = el('div', 'paper note in', el('h2', '', `Asleep at ${clock(steps)}`), el('p', '', `${hours(steps)} of sleep before the 7:00 alarm. ${beat}`), el('p', 'dim', `${spec.morning} Tonight’s show was ${spec.show.title}.`), row);
  // Facing someone else's worry is the point of the game, so it is always one press away.
  if (session.kind === 'own' && !session.left) row.append(button('Leave it for others, face theirs', 'btn', () => void leaveRoom()), button('One more try', 'btn lamp', play));
  else row.append(button('Face someone else’s worry', 'btn', () => void faceOther()), button('One more try', 'btn lamp', play));
  row.append(button('Copy a link to this room', 'quiet', () => void copy(net.toLink(spec, session!.built.seed), 'Link copied. Send it to a friend.')),
    button(session.kind === 'visit' ? 'Back to the neighbourhood' : 'New worry', 'quiet', () => (session?.kind === 'visit' ? void world() : home())));
  ui.append(note, tools()); say(`Asleep at ${clock(steps)}`);
}
async function copy(text: string, ok: string) { try { await navigator.clipboard.writeText(text); toast(ok); } catch { prompt('Copy this:', text); } }
async function leaveRoom() {
  if (!session) return;
  session.left = true; const { spec, seed } = session.built, got = await net.leave(spec, seed);
  await faceOther(got.id);
  toast(got.shared ? `${spec.name} is out there now. We’ll tell you when someone faces it.` : 'Saved on this device. The shared neighbourhood isn’t reachable right now.');
}
/** Flies over the map from your room to a stranger's, preferring rooms nobody has tried much. */
async function faceOther(from = '') {
  const last = session?.roomId ?? '';
  await world(from, false); if (mode !== 'world' || !town) return;
  const others = town.houses.filter((h) => !h.mine && h.id !== last), theirs = others.filter((h) => !h.ours), pool = theirs.length ? theirs : others;
  const low = Math.min(...pool.map((h) => h.faced)), fresh = pool.filter((h) => h.faced === low), next = fresh[Math.floor(Math.random() * fresh.length)];
  await new Promise((r) => setTimeout(r, from ? 1500 : 200)); if (mode !== 'world' || !town || document.querySelector('.card')) return;
  stage.aim.copy(town.at(next.slot)); stage.aimZoom = 13; choose(next, next.ours ? 'Your turn. This one was built by us.' : 'Someone else is awake. This is their worry.');
}

/* ---------- Tonight's five ---------- */
function startNight() { night = { day: dayKey(), index: 0, steps: [] }; nightRoom(); }
function nightRoom() {
  if (!night) return;
  const n = nightly(night.day)[night.index], built = fair(n.spec, n.seed, target(night.index), 8);
  session = { built, kind: 'night', roomId: '', worry: n.worry, tries: 0, best: 0, left: false };
  swap(built, true); view!.age = TIMES.furniture; mode = 'ready'; clear(); frame('build');
  ui.append(el('div', 'status', el('h2', '', built.spec.name), el('p', '', `Room ${night.index + 1} of 5 tonight. Everyone gets the same five.`), startRow()), tools());
}
function nightNext(steps: number) {
  if (!night) return;
  night.steps.push(steps); night.index++;
  if (night.index < 5) return nightRoom();
  const total = night.steps.reduce((a, b) => a + b, 0), rooms = nightly(night.day), all = net.store.read<Record<string, number>>('nights', {});
  const best = all[night.day] ? Math.min(all[night.day], total) : total; all[night.day] = best; net.store.write('nights', all);
  let streak = 0; for (let d = Date.now(); all[dayKey(new Date(d))]; d -= 864e5) streak++;
  const list = el('ol', 'score'); night.steps.forEach((x, i) => list.append(el('li', '', rooms[i].spec.name, el('b', '', clock(x)))));
  const day = night.day; night = null; mode = 'panel'; clear(); frame('side');
  ui.append(el('div', 'paper note in', el('h2', '', 'Five rooms, one night'), el('p', '', `${total} steps in all${best < total ? `. Your best tonight is ${best}` : ''}. ${streak > 1 ? `${streak} nights in a row.` : 'New rooms tomorrow.'}`), list,
    el('div', 'row', button('One more try', 'btn', startNight), button('Copy my score', 'quiet', () => void copy(`While You Slept, ${day}: ${total} steps through five worries. ${location.origin}`, 'Score copied.')), button('Home', 'quiet', home))), tools());
}

/* ---------- Neighbourhood ---------- */
let hoverHouse: House | null = null;
async function world(focus = '', open = true) {
  mode = 'world'; events = []; session = null; night = null; panicEl.style.opacity = '0'; clear();
  ui.append(el('div', 'status', el('h2', '', 'Finding the neighbourhood')));
  const { houses, shared } = await net.neighbourhood(); if (mode !== 'world') return;
  view?.dispose(); view = null; town?.dispose(); town = new Neighbourhood(houses); stage.scene.add(town.group); town.show(true);
  stage.sky('#10231f'); stage.ambient.intensity = 1.1; stage.moon.intensity = 1.5;
  const own = houses.find((h) => h.id === focus) ?? null; stage.aim.copy(town.at(own?.slot ?? 0)); if (own) stage.target.copy(stage.aim); stage.aimZoom = 21; stage.aimShift = { x: 0, y: 0 }; town.highlight(null, own);
  clear(); const players = houses.filter((h) => !h.ours).length;
  ui.append(el('div', 'top paper map', el('h2', '', 'The neighbourhood'), el('p', 'goal', `${players ? `${players} left by ${players === 1 ? 'a player' : 'players'}, ` : ''}${houses.length - players} built by us to start it off.${shared ? '' : ' The shared map is not reachable, so this is what is on your device.'}`)),
    el('div', 'keys', el('span', '', 'Drag to look around. Scroll to zoom. Click a room to face it.')), el('div', 'tools', button('Home', 'quiet', home)));
  if (own && open) choose(own);
}
function choose(h: House, lead = '') {
  hoverHouse = h; town?.highlight(h, null); document.querySelectorAll('.card, .keys').forEach((n) => n.remove());
  const facts = h.faced ? `${h.faced} ${h.faced === 1 ? 'try' : 'tries'} so far, ${h.beaten} got to bed.` : 'Nobody has faced this one yet.';
  ui.append(el('div', 'paper card in', el('h2', '', h.spec.name), el('p', '', `${lead || (h.mine ? 'You left this here.' : h.ours ? 'Built by us.' : 'Left by a player.')} ${facts}`), el('div', 'row', button('Face it', 'btn', () => visit(h)))));
}
function visit(h: House) {
  const built = build(h.spec, h.seed); session = { built, kind: 'visit', roomId: h.mine ? '' : h.id, worry: '', tries: 0, best: 0, left: true };
  swap(built, true); view!.age = TIMES.furniture; clear(); mode = 'ready'; frame('build');
  ui.append(el('div', 'status', el('h2', '', built.spec.name), el('p', '', `Chased by ${built.spec.worry.name}.`), startRow()), tools());
}

/* ---------- Morning report ---------- */
const CAUSE: Partial<Record<Cause, string>> = { worry: 'were caught by the worry itself', spikes: 'fell to the spikes', lane: 'were hit by what flies across', patrol: 'walked into the guard', dawn: 'ran out of night' };
const CAUSE_ONE: Partial<Record<Cause, string>> = { worry: 'was caught by the worry itself', spikes: 'ended on the spikes', lane: 'was hit by what flies across', patrol: 'walked into the guard', dawn: 'ran out of night' };
async function morning(known: net.Report | null = null) {
  const r = known ?? await net.report(); if (!r || (!known && mode !== 'home')) return;
  mode = 'panel'; clear(); swap(build(r.room.spec, r.room.seed), false); frame('side');
  const lost = r.faced - r.beaten, tries = (n: number) => `${n} ${n === 1 ? 'try' : 'tries'}`;
  ui.append(el('div', 'paper note in', el('h2', '', 'While you slept'), el('p', '', `Your worry, ${r.room.name}, was faced in ${tries(r.faced)}. `, el('b', '', r.beaten ? `${r.beaten} made it to bed.` : 'Nobody has made it to bed yet.'), r.best ? ` The quickest was asleep by ${clock(r.best)}.` : ''),
    el('p', '', lost && CAUSE[r.cause as Cause] ? lost === 1 ? `The other try ${CAUSE_ONE[r.cause as Cause]}.` : `Most of the others ${CAUSE[r.cause as Cause]}.` : 'You weren’t the only one up with it.'), el('p', 'dim', r.room.spec.morning),
    el('div', 'row', button('See it in the neighbourhood', 'btn', () => void world(r.room.id)), button('What’s on my mind tonight', 'quiet', home))), tools());
  net.markSeen();
}

/** While you are here, tells you as soon as somebody faces the room you left. */
let news = 0;
setInterval(async () => {
  if (!net.online || document.hidden || !['home', 'panel', 'world'].includes(mode)) return;
  const r = await net.report(); if (!r || r.faced <= news || !['home', 'panel', 'world'].includes(mode)) return;
  news = r.faced; document.querySelector('.news')?.remove();
  const n = el('div', 'paper toast news in', el('span', '', `Someone just faced ${r.room.name}. `), button('Read the report', 'quiet', () => { n.remove(); news = 0; void morning(r); }));
  ui.append(n); sound.phone(); say(n.textContent ?? '');
}, 12000);

/* ---------- Input ---------- */
const KEYS: Record<string, Action> = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3, Space: 4 };
addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.ctrlKey || e.metaKey) return;
  if (e.code === 'Escape' && mode !== 'home') { home(); return; }
  if (e.code === 'KeyR' && (mode === 'play' || mode === 'after') && session) { play(); return; }
  if (e.code === 'KeyH') { hint(); return; }
  if (session?.kind === 'demo' && mode === 'play') { if (KEYS[e.code] !== undefined) { e.preventDefault(); if (!e.repeat) practice(false); } return; }
  const a = KEYS[e.code]; if (a === undefined || !['play', 'ready', 'after'].includes(mode)) return;
  if (e.target instanceof HTMLButtonElement && e.code === 'Space' && mode !== 'play') return;
  e.preventDefault(); wake(); if (e.repeat) return;
  held = a; heldFor = 0; act(a);
});
addEventListener('keyup', (e) => { if (KEYS[e.code] === held) held = null; });
addEventListener('blur', () => { held = null; });
let down: { x: number; y: number; moved: boolean; id: number } | null = null;
const canvas = stage.renderer.domElement;
canvas.addEventListener('pointerdown', (e) => { wake(); down = { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (mode === 'world' && town) {
    if (down && down.id === e.pointerId) {
      const dx = e.clientX - down.x, dy = e.clientY - down.y; if (Math.abs(dx) + Math.abs(dy) > 5) down.moved = true;
      if (down.moved) {
        const a = floorAt(down.x, down.y), b = floorAt(e.clientX, e.clientY); if (a && b) { stage.aim.add(a.sub(b)); stage.aim.x = T.MathUtils.clamp(stage.aim.x, -90, 90); stage.aim.z = T.MathUtils.clamp(stage.aim.z, -90, 90); stage.target.copy(stage.aim); }
        down.x = e.clientX; down.y = e.clientY;
      }
    } else { const h = town.pick(stage.ray(e.clientX, e.clientY)); town.highlight(h ?? hoverHouse, null); canvas.style.cursor = h ? 'pointer' : 'grab'; }
    return;
  }
  if (view && !down) { const p = floorAt(e.clientX, e.clientY), x = p ? Math.round(p.x + HALF) : -1, y = p ? Math.round(p.z + HALF) : -1; view.hover = x >= 0 && y >= 0 && x < SIZE && y < SIZE ? at(x, y) : -1; }
});
canvas.addEventListener('pointerup', (e) => {
  if (!down) return; const dx = e.clientX - down.x, dy = e.clientY - down.y, moved = down.moved; down = null;
  if (mode === 'world' && town) { if (!moved) { const h = town.pick(stage.ray(e.clientX, e.clientY)); if (h) { sound.tap(); choose(h); } } return; }
  if (session?.kind === 'demo' && mode === 'play') return;
  if (Math.hypot(dx, dy) > 24) act(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
  else if (e.pointerType !== 'mouse' && mode === 'play') act(BREATHE);
  else if (view && view.hover >= 0) { view.poke(view.hover); sound.bump(); }
});
canvas.addEventListener('wheel', (e) => { if (mode === 'world') { e.preventDefault(); stage.aimZoom = T.MathUtils.clamp(stage.aimZoom * (1 + e.deltaY * 0.0011), 9, 60); } }, { passive: false });
function floorAt(px: number, py: number) { return stage.ray(px, py).ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3()); }

/* ---------- Loop ---------- */
let last = performance.now();
function tick(now: number) {
  const real = (now - last) / 1000, dt = Math.min(0.05, real), time = now / 1000; last = now;
  if (freeze > 0) freeze -= dt;
  else if (view) {
    view.update(dt, time);
    while (events.length && view.age >= events[0].at) events.shift()!.run();
    if (mode === 'play') {
      if (session?.kind === 'demo') { if (!view.busy && (wait -= dt) <= 0 && !view.state.over) { wait = view.state.step === 3 || view.state.step === 5 ? 1.5 : 0.85; act(ROUTE[view.state.step]); } }
      else if (queued !== null && !view.busy) { const a = queued; queued = null; act(a); }
      else if (held !== null && (heldFor += dt) > 0.21 && !view.busy) { heldFor = 0.07; act(held); }
    }
    if (mode === 'after' && (after -= dt) <= 0) { if (view.state.over === 'won') wonPanel(); else play(); }
    if (hud?.bubble.isConnected) {
      talk -= dt; if (talk <= 0) hud.bubble.style.opacity = '0';
      const p = view.worryOnScreen().project(stage.camera), x = (p.x + 1) / 2 * innerWidth, y = (1 - p.y) / 2 * innerHeight, w = hud.bubble.offsetWidth, h = hud.bubble.offsetHeight;
      hud.bubble.style.transform = `translate(${Math.round(T.MathUtils.clamp(x - w / 2, 8, innerWidth - w - 8))}px,${Math.round(Math.max(8, y - h - 10))}px)`;
    }
  }
  if (mode === 'world') town?.update(time);
  stage.render(dt, real); requestAnimationFrame(tick);
}

const shared = net.fromLink(location.hash);
if (shared) {
  const built = build(shared.spec, shared.seed); session = { built, kind: 'link', roomId: '', worry: '', tries: 0, best: 0, left: true };
  swap(built, true); view!.age = TIMES.furniture; mode = 'ready'; frame('build');
  ui.append(el('div', 'status', el('h2', '', built.spec.name), el('p', '', 'Somebody sent you the thing keeping them up. Can you get past it?'), startRow()), tools());
} else if (!net.store.read('welcomed', 0) && !net.mine().length) { home(); intro(); } else { home(); void morning(); }
stage.target.copy(stage.aim); stage.zoom = stage.aimZoom; stage.shift = { ...stage.aimShift };
requestAnimationFrame(tick);
if (import.meta.env.DEV) Object.assign(window, { wys: { stage, get view() { return view; }, get mode() { return mode; }, act, play, create, world, builtin } });
