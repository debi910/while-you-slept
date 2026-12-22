import * as T from 'three';
import type { Built } from '../core/generate.js';
import { rng } from '../core/rng.js';
import {
  begin, BREATHE, CALM, CELLS, laneFires, patrolAt, Sim, SIZE, spikesUp, xOf, yOf, type Action, type State, type Turn,
} from '../core/sim.js';
import { ball, beast, bed, box, cone, furniture, hero, mat, PALETTES, phoneProp, ring, roundBox, television, TRAP_TINT, tube, wallPiece } from './kit.js';
import type { Stage } from './stage.js';

export const HALF = (SIZE - 1) / 2;
export const place = (cell: number, y = 0) => new T.Vector3(xOf(cell) - HALF, y, yOf(cell) - HALF);
const BIG = 1.22; // the hero and the worry are a little larger than life, so they read at a glance
const FACING = [Math.PI, Math.PI / 2, 0, -Math.PI / 2];
const back = (t: number) => { const s = 1.4, u = Math.min(1, t) - 1; return u * u * ((s + 1) * u + s) + 1; };
const near = (from: number, to: number, k: number) => { let d = (to - from) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return from + d * k; };

/** When each part of a room lands while the AI's choices are being built, in seconds. */
export const TIMES = { floor: 0, walls: 0.5, furniture: 1.0, traps: 1.9, gap: 0.55, after: 0.5 };

interface Part { o: T.Object3D; at: number; y: number; size: number; done: boolean }

export class RoomView {
  readonly group = new T.Group();
  readonly sim: Sim;
  state: State;
  age = 0;
  readonly introEnds: number;
  won = 0; lost = 0;
  private parts: Part[] = [];
  private tiles: T.InstancedMesh;
  private tileY: Float32Array; private tileDip: Float32Array; private tileDelay: Float32Array;
  private hero = hero();
  private worry; private bed = bed(); private tv: ReturnType<typeof television>; private phone: T.Group | null = null;
  private spikes: { o: T.Group; phase: number }[] = [];
  private crumble: T.Group[] = [];
  private belts: { o: T.Group; dir: number }[] = [];
  private lanes: { strip: T.Mesh; shot: T.Group; phase: number; row: boolean; index: number; t: number }[] = [];
  private guards: { o: T.Group; p: Built['room']['patrols'][number] }[] = [];
  private swirl: T.Object3D[] = [];
  private lampLight = new T.PointLight('#ffb15a', 14, 7, 1.6);
  private tvLight = new T.PointLight('#9fdcf0', 0, 7, 1.6);
  private heroLight = new T.PointLight('#ffd9a0', 5, 5, 1.5);
  private breath: T.Mesh;
  private dust: { m: T.Mesh; v: T.Vector3; life: number }[] = [];
  private path: T.Vector3[] = []; private leg = 0; private legTime = 0.11; private slide = false; private heroAngle = 0; private flop = 0; private inhale = 0;
  private arrow = new T.Mesh(new T.RingGeometry(0.26, 0.4, 28), new T.MeshBasicMaterial({ color: '#ffd98a', transparent: true, opacity: 0.95, depthTest: false }));
  private bump = new T.Vector3(); private hopSquash = 0;
  private worryFrom = new T.Vector3(); private worryTo = new T.Vector3(); private worryT = 1; private worryAngle = 0; private worrySize = 1;
  hover = -1;

  constructor(readonly built: Built, private stage: Stage, intro = true) {
    const { room, spec } = built, pal = PALETTES[spec.theme], r = rng(built.seed + 5), g = this.group;
    this.tv = television(spec.show.star, spec.show.set);
    this.sim = new Sim(room); this.state = begin(room);
    this.introEnds = intro ? TIMES.traps + spec.traps.length * TIMES.gap + (spec.rule === 'none' ? 0 : TIMES.gap) + TIMES.gap + TIMES.after : 0;
    if (!intro) this.age = 99;

    const base = new T.Mesh(roundBox(SIZE + 0.8, 0.6, SIZE + 0.8), mat(pal.base)); base.position.y = -0.56; base.receiveShadow = true; g.add(base);
    this.part(base, 0);
    const special = new Set([...room.crumble, ...room.ice, ...room.conveyor.map((c) => c.cell), ...room.teleport]);
    this.tiles = new T.InstancedMesh(roundBox(0.95, 0.24, 0.95), new T.MeshStandardMaterial({ roughness: 0.85 }), CELLS);
    this.tiles.receiveShadow = true; this.tiles.frustumCulled = false; g.add(this.tiles);
    this.tileY = new Float32Array(CELLS); this.tileDip = new Float32Array(CELLS); this.tileDelay = new Float32Array(CELLS);
    const colour = new T.Color();
    for (let c = 0; c < CELLS; c++) {
      this.tileY[c] = special.has(c) ? -40 : -0.13 + r.next() * 0.02;
      this.tileDelay[c] = TIMES.floor + (xOf(c) + yOf(c)) * 0.045 + r.next() * 0.12;
      colour.set((xOf(c) + yOf(c)) % 2 ? pal.a : pal.b).offsetHSL(0, 0, (r.next() - 0.5) * 0.03);
      this.tiles.setColorAt(c, colour);
    }

    const wallAt = (o: T.Object3D, at: number) => { g.add(o); this.part(o, at); };
    const north = new T.Group(); box(north, SIZE + 0.6, 2.4, 0.22, pal.wall, 0, 1.1, -HALF - 0.62); box(north, SIZE + 0.7, 0.14, 0.32, pal.trim, 0, 2.34, -HALF - 0.62); box(north, SIZE + 0.4, 0.2, 0.08, pal.trim, 0, 0.1, -HALF - 0.5);
    const west = new T.Group(); box(west, 0.22, 2.4, SIZE + 0.6, pal.side, -HALF - 0.62, 1.1, 0); box(west, 0.32, 0.14, SIZE + 0.7, pal.trim, -HALF - 0.62, 2.34, 0); box(west, 0.08, 0.2, SIZE + 0.4, pal.trim, -HALF - 0.5, 0.1, 0);
    wallAt(north, TIMES.walls); wallAt(west, TIMES.walls + 0.12);
    const slot = r.int(3);
    for (let i = 0; i < 3; i++) {
      const p = wallPiece(spec.theme, slot + i); p.scale.setScalar(0.86); p.position.set(-2.9 + i * 2.9, 0, -HALF - 0.48); wallAt(p, TIMES.furniture + i * 0.08);
      if (i < 2) { const q = wallPiece(spec.theme, slot + i + 1); q.scale.setScalar(0.86); q.position.set(-HALF - 0.48, 0, 1.9 - i * 3.6); q.rotation.y = Math.PI / 2; wallAt(q, TIMES.furniture + 0.2 + i * 0.08); }
    }
    room.walls.forEach((w, c) => { if (w) this.put(furniture(spec.theme, c * 31 + built.seed), c, TIMES.furniture + 0.1 + r.next() * 0.6); });

    this.put(this.bed.group, room.bed, TIMES.furniture + 0.4);
    if (yOf(room.bed) !== 0) this.bed.group.rotation.y = Math.PI / 2;
    this.lampLight.position.copy(place(room.bed, 1.5)); g.add(this.lampLight);
    this.tv.group.scale.setScalar(0.92); this.put(this.tv.group, room.tv, TIMES.furniture + 0.55); this.tv.group.position.z -= 0.3;
    this.tvLight.position.copy(place(room.tv, 0.9)).add(new T.Vector3(0, 0, 0.8)); g.add(this.tvLight);

    spec.traps.forEach(({ type }, i) => this.addTrap(type, TIMES.traps + i * TIMES.gap, r));

    this.worry = beast(spec.worry.body, spec.worry.colour, spec.worry.eyes);
    this.put(this.worry.group, room.worry, this.introEnds - TIMES.after - 0.35);
    this.worryTo.copy(place(room.worry)); this.worryFrom.copy(this.worryTo);
    this.put(this.hero.group, room.start, this.introEnds - TIMES.after);
    this.path = [place(room.start)]; this.hero.body.position.y = 0;
    this.breath = ring(this.hero.group, 0.42, 0.025, '#bfe9ff', 0, 0.05, 0, 0.9); this.breath.rotation.x = Math.PI / 2; this.breath.visible = false;
    g.add(this.heroLight);
    this.arrow.rotation.x = -Math.PI / 2; this.arrow.visible = false; this.arrow.renderOrder = 5; g.add(this.arrow);
    for (let i = 0; i < 18; i++) { const m = ball(g, 0.06, '#e9d9b8', 0, -50, 0); m.castShadow = false; this.dust.push({ m, v: new T.Vector3(), life: 0 }); }

    // The dark rule: only the hero, the bed lamp and the TV give light.
    stage.ambient.intensity = room.dark ? 0.16 : 1; stage.moon.intensity = room.dark ? 0.1 : 1.3;
    this.heroLight.intensity = room.dark ? 16 : 5; this.heroLight.distance = room.dark ? 4.2 : 5;
    this.lampLight.intensity = room.dark ? 5 : 14;
    this.settle();
  }

  private part(o: T.Object3D, at: number) { this.parts.push({ o, at, y: o.position.y, size: o.scale.x, done: false }); }
  private put(o: T.Object3D, cell: number, at: number) { o.position.copy(place(cell)); this.group.add(o); this.part(o, at); return o; }

  private addTrap(type: string, at: number, r: ReturnType<typeof rng>) {
    const { room } = this.built;
    if (type === 'spikes') for (const s of room.spikes) {
      const o = new T.Group();
      box(o, 0.82, 0.03, 0.82, '#6b4a2c', 0, 0.0, 0);
      const pins = new T.Group(); o.add(pins);
      for (const [x, z] of [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22], [0, 0]]) { tube(pins, 0.055, 0.055, 0.4, TRAP_TINT.spikes, x, 0.2, z); cone(pins, 0.055, 0.17, '#f6e9cf', x, 0.48, z); }
      this.put(o, s.cell, at + r.next() * 0.25); this.spikes.push({ o: pins, phase: s.phase });
    }
    if (type === 'crumble') for (const c of room.crumble) {
      const o = new T.Group(); const t = box(o, 0.93, 0.2, 0.93, TRAP_TINT.crumble, 0, -0.12, 0); t.rotation.z = 0.03;
      for (let i = 0; i < 3; i++) box(o, 0.035, 0.02, 0.5, '#1c120c', -0.15 + i * 0.15, -0.01, (i - 1) * 0.1).rotation.y = 0.7 - i * 0.8;
      this.put(o, c, at + r.next() * 0.25); this.crumble.push(o);
    }
    if (type === 'ice') for (const c of room.ice) {
      const o = new T.Group(); const t = new T.Mesh(roundBox(0.97, 0.22, 0.97), mat(TRAP_TINT.ice, 0.12, 0.12)); t.position.y = -0.11; t.receiveShadow = true; o.add(t);
      for (let i = 0; i < 2; i++) box(o, 0.4, 0.01, 0.04, '#ffffff', -0.1 + i * 0.2, 0.004, -0.1 + i * 0.22).rotation.y = 0.7;
      this.put(o, c, at + r.next() * 0.25);
    }
    if (type === 'conveyor') for (const c of room.conveyor) {
      const o = new T.Group(); box(o, 0.95, 0.22, 0.95, TRAP_TINT.conveyor, 0, -0.11, 0);
      const arrows = new T.Group(); o.add(arrows);
      for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const a = box(arrows, 0.34, 0.02, 0.09, '#f2b63d', s * 0.12, 0.01, -0.3 + i * 0.3); a.rotation.y = s * 0.75; }
      o.rotation.y = FACING[c.dir]; this.put(o, c.cell, at + r.next() * 0.25); this.belts.push({ o: arrows, dir: c.dir });
    }
    if (type === 'teleport') for (const c of room.teleport) {
      const o = new T.Group(); box(o, 0.95, 0.2, 0.95, '#2b3f3a', 0, -0.12, 0); tube(o, 0.38, 0.38, 0.03, '#060c0a', 0, 0, 0);
      const s = ring(o, 0.36, 0.05, '#6fd0c0', 0, 0.02, 0, 0.8); s.rotation.x = Math.PI / 2;
      const s2 = new T.Group(); for (let i = 0; i < 5; i++) ball(s2, 0.035, '#bff5ea', Math.cos(i * 1.26) * 0.24, 0.04, Math.sin(i * 1.26) * 0.24, 1); o.add(s2); this.swirl.push(s2);
      this.put(o, c, at + r.next() * 0.2);
    }
    if (type === 'phone') { this.phone = phoneProp(); this.put(this.phone, room.phone, at); }
    if (type === 'lane') for (const l of room.lanes) {
      const strip = new T.Mesh(new T.PlaneGeometry(l.row ? SIZE : 0.9, l.row ? 0.9 : SIZE), new T.MeshBasicMaterial({ color: '#ff5a36', transparent: true, opacity: 0, depthWrite: false }));
      strip.rotation.x = -Math.PI / 2; strip.position.set(l.row ? 0 : l.index - HALF, 0.03, l.row ? l.index - HALF : 0); this.group.add(strip);
      const mouth = new T.Group(); const b = tube(mouth, 0.24, 0.3, 0.42, TRAP_TINT.lane, 0, 0.42, 0); b.rotation.x = Math.PI / 2; const h = tube(mouth, 0.17, 0.17, 0.44, '#14201c', 0, 0.42, 0.02); h.rotation.x = Math.PI / 2; box(mouth, 0.3, 0.3, 0.3, '#432718', 0, 0.14, -0.05);
      mouth.position.set(l.row ? -HALF - 0.42 : l.index - HALF, 0, l.row ? l.index - HALF : -HALF - 0.42); mouth.rotation.y = l.row ? Math.PI / 2 : 0; this.group.add(mouth); this.part(mouth, at);
      const shot = new T.Group(); const p = cone(shot, 0.2, 0.62, '#fff6e4', 0, 0.42, 0, 3); p.rotation.x = Math.PI / 2; cone(shot, 0.1, 0.4, '#ee5a36', 0, 0.48, -0.1, 3).rotation.x = Math.PI / 2; shot.rotation.y = mouth.rotation.y; shot.visible = false; this.group.add(shot);
      this.lanes.push({ strip, shot, phase: l.phase, row: l.row, index: l.index, t: 1 });
    }
    if (type === 'patrol') for (const p of room.patrols) {
      const o = new T.Group(); tube(o, 0.2, 0.27, 0.42, TRAP_TINT.patrol, 0, 0.24, 0); ball(o, 0.24, '#f0dcb4', 0, 0.56, 0); tube(o, 0.27, 0.27, 0.05, TRAP_TINT.patrol, 0, 0.7, 0); tube(o, 0.17, 0.2, 0.14, TRAP_TINT.patrol, 0, 0.78, 0);
      for (const s of [-1, 1]) { ball(o, 0.04, '#14201c', s * 0.09, 0.57, 0.21); const b = box(o, 0.13, 0.03, 0.03, '#14201c', s * 0.09, 0.645, 0.22); b.rotation.z = -s * 0.4; }
      ball(o, 0.07, '#ffd98a', 0.3, 0.4, 0.12, 1.4); this.put(o, patrolAt(p, 0), at);
      p.cells.forEach((c, i) => { if (i) { const d = box(this.group, 0.1, 0.02, 0.1, TRAP_TINT.patrol, 0, 0.012, 0); d.position.lerpVectors(place(p.cells[i - 1], 0.012), place(c, 0.012), 0.5); } });
      this.guards.push({ o, p });
    }
  }

  get ready() { return this.age >= this.introEnds; }
  get busy() { return this.leg < this.path.length - 1 && this.leg + this.legT < this.path.length - 1.35; }
  private legT = 0;

  reset() {
    this.state = begin(this.built.room); this.lost = 0; this.won = 0;
    this.path = [place(this.built.room.start)]; this.leg = 0; this.legT = 0;
    this.worryTo.copy(place(this.built.room.worry)); this.worryFrom.copy(this.worryTo); this.worryT = 1; this.worrySize = 1;
    this.hero.group.visible = true; this.hero.group.rotation.set(0, 0, 0); this.hero.group.scale.setScalar(BIG);
    this.crumble.forEach((o) => { o.position.y = 0; o.rotation.set(0, 0, 0); o.visible = true; });
    if (this.phone) this.phone.visible = true;
    this.puff(this.path[0], 6); this.settle();
  }

  play(action: Action): Turn {
    const before = this.state, t = this.sim.turn(before, action), s = t.state;
    const dir = action === BREATHE ? -1 : this.built.room.mirror && action % 2 ? 4 - action : action;
    if (dir >= 0) this.heroAngle = FACING[dir];
    if (t.bumped) { if (dir >= 0) this.bump.set([0, 1, 0, -1][dir] * 0.22, 0, [-1, 0, 1, 0][dir] * 0.22); return t; }
    this.state = s;
    this.path = t.path.map((c) => place(c)); this.leg = 0; this.legT = 0; this.slide = t.path.length > 2 || t.pushed;
    if (dir < 0) { this.inhale = 1; if (this.path.length === 1) this.path = [this.path[0]]; }
    else { this.puff(this.path[0], 3); this.tileDip[t.path[0]] = 0.05; }
    this.worryFrom.copy(this.worry.group.position).setY(0); this.worryTo.copy(place(s.worry)); this.worryT = 0;
    if (!before.phone && s.phone && this.phone) { this.phone.visible = false; this.puff(place(this.built.room.phone), 6); }
    if (s.over === 'lost') this.lost = 0.001;
    if (s.over === 'won') this.won = 0.001;
    this.settle();
    return t;
  }

  /** Puts everything that depends only on the step count where it belongs. */
  private settle() {
    const { room } = this.built, s = this.state;
    for (const l of this.lanes) if (s.step && laneFires(l.phase, s.step)) l.t = 0;
    this.tv.draw(performance.now() / 1000, s.show);
    room.crumble.forEach((_, i) => { if (s.gone & (1 << i) && this.crumble[i].position.y > -0.01) this.crumble[i].position.y = -0.02; });
  }

  private puff(at: T.Vector3, n: number) {
    for (const d of this.dust) if (d.life <= 0 && n-- > 0) { d.life = 0.45; d.m.position.copy(at).setY(0.08); d.v.set((Math.random() - 0.5) * 2, 0.7 + Math.random() * 0.8, (Math.random() - 0.5) * 2); }
  }

  poke(cell: number) { this.tileDip[cell] = Math.max(this.tileDip[cell], 0.09); }

  get screen() { return this.tv.canvas; }
  /** Marks one square, used by the hint. */
  point(cell: number) { this.arrow.visible = cell >= 0; if (cell >= 0) this.arrow.position.copy(place(cell, 0.06)); }
  worryOnScreen() { return this.worry.group.position.clone().setY(1.25 * this.worrySize); }

  update(dt: number, time: number) {
    this.age += dt;
    const s = this.state, m = new T.Matrix4(), calm = this.stage.calm, intro = this.age < this.introEnds + 0.6;
    for (let c = 0; c < CELLS; c++) {
      this.tileDip[c] *= Math.exp(-dt * 7);
      let y = this.tileY[c] - this.tileDip[c] - (c === this.hover ? 0.05 : 0);
      if (intro && !calm) { const k = (this.age - this.tileDelay[c]) / 0.45; y -= (1 - back(Math.max(0, k))) * 5; if (k <= 0) y = -40; }
      m.setPosition(xOf(c) - HALF, y, yOf(c) - HALF); this.tiles.setMatrixAt(c, m);
    }
    this.tiles.instanceMatrix.needsUpdate = true;
    for (const p of this.parts) if (!p.done) {
      const k = (this.age - p.at) / 0.5;
      if (k >= 1) { p.done = true; p.o.visible = true; p.o.position.y = p.y; p.o.scale.setScalar(p.size); continue; }
      p.o.visible = k > 0;
      if (k > 0) { const e = calm ? 1 : back(k); p.o.position.y = p.y + (1 - e) * 4.5; p.o.scale.setScalar(p.size * (0.35 + 0.65 * e)); }
    }

    for (const p of this.spikes) {
      const up = spikesUp(p.phase, s.step), next = spikesUp(p.phase, s.step + 1);
      p.o.position.y += ((up ? 0 : next ? -0.3 : -0.47) + (next && !up ? Math.sin(time * 40) * 0.012 : 0) - p.o.position.y) * Math.min(1, dt * 22);
    }
    this.crumble.forEach((o, i) => { if (s.gone & (1 << i)) { o.position.y -= dt * 6; o.rotation.x += dt * 1.6; o.visible = o.position.y > -4; } });
    if (this.arrow.visible) this.arrow.scale.setScalar(1 + Math.sin(time * 6) * 0.12);
    for (const b of this.belts) b.o.position.z = (time * 0.5) % 0.3 - 0.15;
    for (const o of this.swirl) o.rotation.y = time * 3;
    if (this.phone?.visible && this.age > this.introEnds) { const buzz = (s.step + 1) % 6 === 0; this.phone.rotation.y = buzz ? Math.sin(time * 60) * 0.12 : 0; }
    for (const l of this.lanes) {
      const warn = laneFires(l.phase, s.step + 1);
      (l.strip.material as T.MeshBasicMaterial).opacity += ((warn && this.ready ? 0.32 + Math.sin(time * 12) * 0.08 : 0) - (l.strip.material as T.MeshBasicMaterial).opacity) * Math.min(1, dt * 14);
      l.t += dt / 0.3; l.shot.visible = l.t < 1;
      const far = -HALF - 0.4 + l.t * (SIZE + 0.4);
      l.shot.position.set(l.row ? far : l.index - HALF, 0, l.row ? l.index - HALF : far);
    }
    for (const g of this.guards) if (this.age > this.introEnds - 0.6) {
      const to = place(patrolAt(g.p, s.step)), o = g.o.position, dx = to.x - o.x, dz = to.z - o.z;
      if (Math.abs(dx) + Math.abs(dz) > 0.02) g.o.rotation.y = near(g.o.rotation.y, Math.atan2(dx, dz), Math.min(1, dt * 12));
      o.x += dx * Math.min(1, dt * 14); o.z += dz * Math.min(1, dt * 14); g.o.rotation.z = Math.sin(time * 9) * 0.05;
    }

    this.moveHero(dt, time);
    this.moveWorry(dt, time);
    this.tv.draw(performance.now() / 1000, s.show);
    this.tvLight.intensity += ((s.show ? 12 + Math.sin(time * 11) * 2 : 0) - this.tvLight.intensity) * Math.min(1, dt * 6);
    const open = s.show && s.phone; // the bed is inviting once you may use it
    this.lampLight.intensity += ((this.built.room.dark ? (open ? 14 : 4) : open ? 30 + Math.sin(time * 4) * 5 : 10) - this.lampLight.intensity) * Math.min(1, dt * 5);
    this.bed.cover.position.z = 0.17 + (open ? 0.1 : 0);
    for (const d of this.dust) if (d.life > 0) {
      d.life -= dt; d.v.y -= dt * 4; d.m.position.addScaledVector(d.v, dt); d.m.scale.setScalar(Math.max(0.01, d.life / 0.45));
      if (d.life <= 0) d.m.position.y = -50;
    }
  }

  private moveHero(dt: number, time: number) {
    const h = this.hero, g = h.group;
    if (this.age < this.introEnds) return;
    const last = this.path.length - 1;
    let hop = 0;
    if (this.leg < last) {
      this.legT += dt / (this.slide && this.leg > 0 ? 0.07 : this.legTime);
      while (this.legT >= 1 && this.leg < last) { this.legT -= 1; this.leg++; if (this.leg === last) { this.legT = 0; this.hopSquash = 1; this.puff(this.path[last], 2); } }
    }
    const a = this.path[this.leg], b = this.path[Math.min(last, this.leg + 1)], far = a.distanceTo(b) > 1.5;
    if (this.leg < last && !(this.slide && this.leg > 0)) hop = Math.sin(this.legT * Math.PI) * 0.34;
    if (far && this.leg < last) { g.scale.setScalar(Math.max(0.05, Math.abs(1 - this.legT * 2))); g.position.copy(this.legT < 0.5 ? a : b); }
    else { g.scale.setScalar(BIG); g.position.lerpVectors(a, b, this.leg < last ? this.legT : 0); }
    this.bump.multiplyScalar(Math.exp(-dt * 16)); g.position.add(this.bump); g.position.y = hop;
    g.rotation.y = near(g.rotation.y, this.heroAngle, Math.min(1, dt * 18));
    this.hopSquash *= Math.exp(-dt * 11); this.inhale = Math.max(0, this.inhale - dt * 2.2);
    const chest = Math.sin(this.inhale * Math.PI) * 0.13 + Math.sin(time * 2.4) * 0.012;
    h.body.scale.set(1 + this.hopSquash * 0.16 + chest, 1 - this.hopSquash * 0.2 + hop * 0.35 + chest * 0.6, 1 + this.hopSquash * 0.16 + chest);
    this.flop += ((hop ? 0.7 : 0) - this.flop) * Math.min(1, dt * 9);
    h.cap.rotation.x = -this.flop * 0.5; h.tail.forEach((t, i) => { t.position.y += (([0.05, 0.17, 0.28, 0.34, 0.32, 0.26][i] + this.flop * i * 0.05) - t.position.y) * Math.min(1, dt * 12); });
    if (this.state.panic >= 6 && !this.state.over) g.position.x += Math.sin(time * 55) * 0.015;
    this.breath.visible = this.inhale > 0; this.breath.scale.setScalar(1 + (1 - this.inhale) * 1.6);
    if (this.lost) { this.lost += dt; const k = Math.min(1, this.lost / 0.35); g.rotation.z = k * 1.5; g.position.y = Math.sin(k * Math.PI) * 0.5; if (this.state.cause === 'worry') g.scale.setScalar(BIG * (1 - k * 0.9)); }
    if (this.won) {
      this.won += dt; const k = Math.min(1, Math.max(0, this.won - 0.12) / 0.35);
      const west = yOf(this.built.room.bed) !== 0;
      g.position.y = 0.42 * k + Math.sin(k * Math.PI) * 0.6; g.scale.setScalar(BIG * (1 - 0.3 * k));
      g.rotation.set(west ? 0 : -1.45 * k, west ? 0 : 0, west ? 1.45 * k : 0);
    }
    this.heroLight.position.copy(g.position).add(new T.Vector3(0.3, 1.3, 0.6));
  }

  private moveWorry(dt: number, time: number) {
    const w = this.worry, s = this.state, g = w.group;
    if (this.age < this.introEnds - 0.4) return;
    this.worryT = Math.min(1, this.worryT + dt / 0.16);
    const e = this.worryT * this.worryT * (3 - 2 * this.worryT), watching = s.watching > 0;
    g.position.lerpVectors(this.worryFrom, this.worryTo, e);
    const still = s.panic < CALM && !watching;
    g.position.y = Math.sin(e * Math.PI) * (this.worryFrom.distanceTo(this.worryTo) > 0.1 ? 0.22 : 0) + (watching ? 0 : Math.sin(time * (2 + s.panic)) * 0.03);
    if (watching && this.worryTo.distanceTo(place(this.built.room.tv)) < 0.1) { g.position.z += 0.42; }
    const size = this.state.over === 'won' ? 0.45 : watching ? 0.85 : 0.8 + s.panic * 0.075;
    this.worrySize += (size - this.worrySize) * Math.min(1, dt * 7);
    const lunge = this.lost && s.cause === 'worry' ? 1 + Math.sin(Math.min(1, this.lost / 0.3) * Math.PI) * 0.6 : 1;
    g.scale.setScalar(this.worrySize * lunge * BIG);
    w.skin.scale.set(1, 1 + Math.sin(time * (3 + s.panic * 1.4)) * (0.02 + s.panic * 0.007), 1);
    if (s.panic >= 6 && !watching) g.position.x += Math.sin(time * 47) * 0.02;
    // It never turns its back to the camera, so you can always read its face.
    const look = watching ? place(this.built.room.tv) : this.hero.group.position;
    this.worryAngle = near(this.worryAngle, watching ? Math.PI : T.MathUtils.clamp(Math.atan2(look.x - g.position.x, look.z - g.position.z), -0.75, 1.5), Math.min(1, dt * 7));
    g.rotation.y = this.worryAngle;
    w.popcorn.visible = watching;
    const lid = still ? 0.35 : watching ? 1.15 : 1 + s.panic * 0.03, blink = Math.sin(time * 1.7) > 0.985 ? 0.1 : 1;
    for (const eye of w.eyes) eye.scale.y += (lid * blink - eye.scale.y) * Math.min(1, dt * 20);
    if (w.jaw) w.jaw.rotation.x = -0.15 - (still ? 0 : 0.25 + Math.abs(Math.sin(time * (3 + s.panic))) * 0.4);
  }

  dispose() { this.group.removeFromParent(); this.tiles.dispose(); }
}
