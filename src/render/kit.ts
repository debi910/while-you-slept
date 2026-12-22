import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { Body, Colour, SetName, Star, Theme, Trap } from '../core/menu.js';
import { rng } from '../core/rng.js';

const materials = new Map<string, T.MeshStandardMaterial>();
export function mat(colour: string, glow = 0, rough = 0.82): T.MeshStandardMaterial {
  const key = `${colour}|${glow}|${rough}`;
  let m = materials.get(key);
  if (!m) {
    m = new T.MeshStandardMaterial({ color: colour, roughness: rough, emissive: glow ? colour : '#000000', emissiveIntensity: glow });
    materials.set(key, m);
  }
  return m;
}

const shapes = new Map<string, T.BufferGeometry>();
function shape(key: string, make: () => T.BufferGeometry) {
  let g = shapes.get(key);
  if (!g) shapes.set(key, (g = make()));
  return g;
}
export const roundBox = (w: number, h: number, d: number) =>
  shape(`b${w.toFixed(2)},${h.toFixed(2)},${d.toFixed(2)}`, () => new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.18));

function add(p: T.Object3D, g: T.BufferGeometry, c: string, x: number, y: number, z: number, glow = 0) {
  const m = new T.Mesh(g, mat(c, glow));
  m.position.set(x, y, z);
  m.castShadow = !glow;
  m.receiveShadow = true;
  p.add(m);
  return m;
}
export const box = (p: T.Object3D, w: number, h: number, d: number, c: string, x: number, y: number, z: number, glow = 0) =>
  add(p, roundBox(w, h, d), c, x, y, z, glow);
export const ball = (p: T.Object3D, r: number, c: string, x: number, y: number, z: number, glow = 0) =>
  add(p, shape(`s${r.toFixed(3)}`, () => new T.SphereGeometry(r, 18, 14)), c, x, y, z, glow);
export const tube = (p: T.Object3D, a: number, b: number, h: number, c: string, x: number, y: number, z: number, glow = 0) =>
  add(p, shape(`c${a},${b},${h}`, () => new T.CylinderGeometry(a, b, h, 18)), c, x, y, z, glow);
export const cone = (p: T.Object3D, r: number, h: number, c: string, x: number, y: number, z: number, sides = 6) =>
  add(p, shape(`k${r},${h},${sides}`, () => new T.ConeGeometry(r, h, sides)), c, x, y, z);
export const ring = (p: T.Object3D, r: number, t: number, c: string, x: number, y: number, z: number, glow = 0) =>
  add(p, shape(`t${r},${t}`, () => new T.TorusGeometry(r, t, 10, 28)), c, x, y, z, glow);

export interface Palette { a: string; b: string; wall: string; side: string; trim: string; base: string; sky: string }
export const PALETTES: Record<Theme, Palette> = {
  library: { a: '#a8683b', b: '#8f5530', wall: '#1f5a50', side: '#25685c', trim: '#c9973f', base: '#432718', sky: '#10231f' },
  classroom: { a: '#d8b27a', b: '#c39a62', wall: '#5b7f8c', side: '#688f9c', trim: '#f0e2c0', base: '#4a3522', sky: '#13222a' },
  stage: { a: '#7a3a2a', b: '#66301f', wall: '#a3241f', side: '#b52c25', trim: '#e2b04a', base: '#2a1410', sky: '#1d1213' },
  office: { a: '#8aa39a', b: '#76908a', wall: '#d8cbb0', side: '#e4d8bf', trim: '#5f6f68', base: '#2f3d3a', sky: '#15211f' },
  kitchen: { a: '#f0dfbd', b: '#d8573c', wall: '#7fae9b', side: '#8bbba8', trim: '#fff4dc', base: '#5a3322', sky: '#15231f' },
  party: { a: '#e0a13c', b: '#cf8c2b', wall: '#b04a6a', side: '#c0577a', trim: '#ffe2a8', base: '#4d2230', sky: '#21141a' },
};
export const INK: Record<Colour, string> = { red: '#c9392b', gold: '#d99a26', teal: '#25857a', plum: '#8a3f6b', blue: '#33659c', moss: '#6b8f3c' };
const PAINT = ['#d9492b', '#f2b63d', '#2f8f83', '#f0dcb4', '#c96f8b', '#3d6fa3', '#7fa650'];
const CREAM = '#f6e9cf', DARK = '#14201c', WOOD = '#7a4a2b';

export function hero() {
  const g = new T.Group(), body = new T.Group(), cap = new T.Group();
  g.add(body); body.add(cap);
  add(body, shape('hero', () => new T.CapsuleGeometry(0.25, 0.28, 8, 20)), '#f4e4c6', 0, 0.45, 0);
  tube(body, 0.262, 0.28, 0.2, '#2f8f83', 0, 0.36, 0);
  for (const s of [-1, 1]) {
    ball(body, 0.04, DARK, s * 0.1, 0.62, 0.232);
    ball(body, 0.03, '#eea98a', s * 0.17, 0.54, 0.19);
    ball(body, 0.09, '#ee5a36', s * 0.13, 0.09, 0.06);
  }
  cap.position.set(0, 0.74, 0);
  const brim = ring(cap, 0.225, 0.06, CREAM, 0, 0, 0); brim.rotation.x = Math.PI / 2;
  const tail: T.Mesh[] = [];
  [[0, 0.05, 0, 0.235], [0.02, 0.17, -0.03, 0.19], [0.05, 0.28, -0.08, 0.14], [0.11, 0.34, -0.15, 0.1], [0.18, 0.32, -0.22, 0.07]]
    .forEach(([x, y, z, r], i) => tail.push(ball(cap, r, i % 2 ? '#f7c95c' : '#f2b63d', x, y, z)));
  tail.push(ball(cap, 0.085, CREAM, 0.23, 0.26, -0.27));
  return { group: g, body, cap, tail };
}

export interface Beast { group: T.Group; skin: T.Group; eyes: T.Group[]; jaw: T.Object3D | null; popcorn: T.Group }
/** The worry is assembled from parts the AI picked: body, colour and number of eyes. */
export function beast(body: Body, colour: Colour, count: number): Beast {
  const c = INK[colour], group = new T.Group(), skin = new T.Group();
  group.add(skin);
  let jaw: T.Object3D | null = null, eyeY = 0.62, eyeZ = 0.34, spread = 0.18;
  const teeth = (p: T.Object3D, y: number, z: number, n: number, flip: boolean) => {
    for (let i = 0; i < n; i++) { const t = cone(p, 0.045, 0.13, '#ffffff', (i - (n - 1) / 2) * 0.105, y, z, 4); if (flip) t.rotation.x = Math.PI; }
  };
  if (body === 'book') {
    box(skin, 0.74, 0.09, 0.62, c, 0, 0.12, 0); box(skin, 0.64, 0.11, 0.54, CREAM, 0, 0.21, 0);
    jaw = new T.Group(); jaw.position.set(0, 0.28, -0.28); skin.add(jaw);
    box(jaw, 0.74, 0.09, 0.62, c, 0, 0.15, 0.28); box(jaw, 0.64, 0.1, 0.54, CREAM, 0, 0.06, 0.28);
    teeth(skin, 0.33, 0.23, 5, false); teeth(jaw, -0.04, 0.52, 5, true);
    eyeY = 0.3; eyeZ = 0.4;
  } else if (body === 'screen') {
    box(skin, 0.78, 0.6, 0.22, DARK, 0, 0.55, 0); box(skin, 0.66, 0.48, 0.03, c, 0, 0.55, 0.115, 0.7);
    tube(skin, 0.06, 0.06, 0.2, DARK, 0, 0.18, 0); tube(skin, 0.22, 0.26, 0.06, DARK, 0, 0.06, 0);
    teeth(skin, 0.45, 0.15, 5, true); eyeY = 0.68; eyeZ = 0.15;
  } else if (body === 'tower') {
    for (let i = 0; i < 4; i++) box(skin, 0.62 - i * 0.05, 0.22, 0.52 - i * 0.05, i % 2 ? CREAM : c, i % 2 ? 0.05 : -0.04, 0.14 + i * 0.22, 0).rotation.y = i * 0.25;
    teeth(skin, 0.44, 0.27, 4, true); eyeY = 0.82; eyeZ = 0.2;
  } else if (body === 'spiky') {
    ball(skin, 0.34, c, 0, 0.42, 0);
    const r = rng(9);
    for (let i = 0; i < 16; i++) {
      const v = new T.Vector3(r.next() - 0.5, r.next() - 0.2, r.next() - 0.7).normalize();
      const k = cone(skin, 0.08, 0.26, c, v.x * 0.38, 0.42 + v.y * 0.38, v.z * 0.38, 5);
      k.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v);
    }
    teeth(skin, 0.3, 0.31, 4, true); eyeY = 0.53; eyeZ = 0.29;
  } else if (body === 'cloud') {
    [[0, 0.5, 0, 0.32], [-0.27, 0.42, 0.02, 0.22], [0.28, 0.43, 0, 0.23], [0.1, 0.68, -0.05, 0.22], [-0.13, 0.66, -0.04, 0.2]]
      .forEach(([x, y, z, r]) => ball(skin, r, c, x, y, z));
    for (let i = 0; i < 4; i++) cone(skin, 0.035, 0.14, '#9fd0e6', -0.22 + i * 0.15, 0.14, 0, 6);
    teeth(skin, 0.4, 0.29, 4, true); eyeY = 0.6; eyeZ = 0.26;
  } else {
    const b = ball(skin, 0.36, c, 0, 0.38, 0); b.scale.y = 1.1;
    tube(skin, 0.36, 0.42, 0.16, c, 0, 0.1, 0);
    for (const s of [-1, 1]) cone(skin, 0.08, 0.22, CREAM, s * 0.2, 0.78, 0, 8).rotation.z = -s * 0.35;
    teeth(skin, 0.28, 0.35, 5, true); eyeY = 0.52; eyeZ = 0.29;
  }
  const eyes: T.Group[] = [];
  const size = count > 3 ? 0.085 : 0.11;
  spread = count > 1 ? Math.min(0.24, 0.5 / count) : 0;
  for (let i = 0; i < count; i++) {
    const e = new T.Group();
    e.position.set((i - (count - 1) / 2) * spread, eyeY + (i % 2) * 0.06, eyeZ);
    ball(e, count === 1 ? 0.17 : size, '#fff3d6', 0, 0, 0, 0.55);
    ball(e, count === 1 ? 0.08 : size * 0.5, DARK, 0, 0, count === 1 ? 0.12 : size * 0.72);
    (body === 'book' ? jaw! : skin).add(e); eyes.push(e);
  }
  const popcorn = new T.Group();
  tube(popcorn, 0.13, 0.1, 0.2, '#ee5a36', 0, 0.1, 0);
  for (let i = 0; i < 7; i++) ball(popcorn, 0.05, CREAM, Math.cos(i) * 0.07, 0.22 + (i % 2) * 0.03, Math.sin(i * 2) * 0.07);
  popcorn.position.set(0.42, 0, 0.3); popcorn.visible = false; group.add(popcorn);
  return { group, skin, eyes, jaw, popcorn };
}

export function bed() {
  const g = new T.Group();
  box(g, 0.94, 0.26, 0.98, WOOD, 0, 0.13, 0); box(g, 0.86, 0.16, 0.9, CREAM, 0, 0.32, 0);
  const cover = box(g, 0.92, 0.15, 0.6, '#3d6fa3', 0, 0.4, 0.17);
  box(g, 0.93, 0.05, 0.14, '#f2b63d', 0, 0.48, 0.0);
  box(g, 0.56, 0.15, 0.25, '#ffffff', 0, 0.45, -0.3); box(g, 0.98, 0.78, 0.09, WOOD, 0, 0.39, -0.48);
  return { group: g, cover };
}

const SKY: Record<SetName, [string, string, string]> = {
  meadow: ['#8fd3e8', '#7fa650', '#fff3c4'], sea: ['#2f7f9c', '#e0c27a', '#bfe9ff'], space: ['#1b1f3d', '#8a8fa8', '#fff3c4'],
  city: ['#e8a06a', '#5b5f6b', '#33363f'], kitchen: ['#f3dcae', '#c26a45', '#ffffff'], desert: ['#f4c27a', '#d08b4a', '#d9492b'],
};
/** Tiny pixel actors, one character per pixel. */
const SPRITES: Record<Star, { rows: string[]; ink: Record<string, string> }> = {
  goat: { rows: ['h..h......', '.hh.......', 'wwww......', 'wkww......', 'pwwwwwwwww', '.b.wwwwwww', '...wwwwwww', '...w.w.w.w', '...k.k.k.k'], ink: { h: '#a08050', w: '#ffffff', k: '#22282a', p: '#e79a94', b: '#a08050' } },
  duck: { rows: ['..yyy.....', '.ykyy.....', 'ooyyy.....', '..yyy...y.', '..yyyyyyy.', '..yydddyy.', '...yyyyy..', '....o.o...', '...oo.oo..'], ink: { y: '#ffd23f', k: '#22282a', o: '#f07f2f', d: '#e0a820' } },
  robot: { rows: ['....r.....', '..ssssss..', '..scsscs..', '..ssssss..', '....ss....', '.ssssssss.', 's.srrrrs.s', 's.ssssss.s', '..ss..ss..'], ink: { r: '#ee5a36', s: '#c4d0d4', c: '#22a0b8' } },
  snail: { rows: ['w..w......', 'w..w.ccc..', 'gggg.cdddc', 'gkgg.cdcdc', '.ggg.cddcc', '..gggcccc.', '..gggggggg', '...ggggggg'], ink: { w: '#e6d9a8', g: '#e6d9a8', k: '#22282a', c: '#c9563a', d: '#f0a46a' } },
  cake: { rows: ['....f.....', '....w.....', '..pppppp..', '.pppppppp.', '.pwpwpwpw.', '.cckcckcc.', '.cccccccc.', '.cccmmccc.', '..k....k..'], ink: { f: '#ffb02e', w: '#ffffff', p: '#f08fb0', c: '#d99a5a', k: '#22282a', m: '#8a3a2a' } },
  octopus: { rows: ['...vvvv...', '..vvvvvv..', '..vwvvwv..', '..vkvvkv..', '..vvvvvv..', '.vvvvvvvv.', 'v.v.vv.v.v', 'v.v.vv.v.v', '.v.v..v.v.'], ink: { v: '#c25a8a', w: '#ffffff', k: '#22282a' } },
};

export function television(star: Star, set: SetName) {
  const g = new T.Group();
  box(g, 0.86, 0.26, 0.5, WOOD, 0, 0.13, 0); box(g, 0.8, 0.62, 0.44, '#d9492b', 0, 0.58, 0);
  const canvas = document.createElement('canvas'); canvas.width = 64; canvas.height = 48;
  const texture = new T.CanvasTexture(canvas); texture.magFilter = T.NearestFilter; texture.colorSpace = T.SRGBColorSpace;
  const screen = new T.Mesh(new T.PlaneGeometry(0.52, 0.42), new T.MeshBasicMaterial({ map: texture, toneMapped: false }));
  screen.position.set(-0.08, 0.59, 0.226); g.add(screen);
  for (const y of [0.7, 0.55]) ball(g, 0.045, '#f2b63d', 0.29, y, 0.22);
  for (const s of [-1, 1]) { const a = tube(g, 0.012, 0.012, 0.42, '#c9c2b0', s * 0.12, 1.06, 0); a.rotation.z = -s * 0.5; ball(g, 0.03, CREAM, s * 0.22, 1.24, 0); }
  const pen = canvas.getContext('2d')!;
  let last = -1, since = 0, was = false;
  /** Off: a dim dot. On: the show the AI wrote, drawn live in pixels. */
  const draw = (t: number, on: boolean) => {
    const frame = Math.floor(t * 8);
    if (frame === last) return;
    last = frame;
    if (on !== was) { was = on; since = frame; }
    const [sky, ground, extra] = SKY[set], { rows, ink } = SPRITES[star];
    pen.fillStyle = on ? sky : '#0c1512'; pen.fillRect(0, 0, 64, 48);
    if (on && frame - since < 5) { // tuning in
      for (let i = 0; i < 90; i++) { pen.fillStyle = i % 3 ? '#e8f4f0' : '#22302c'; pen.fillRect(Math.random() * 64, Math.random() * 48, 5, 2); }
    } else if (on) {
      pen.fillStyle = ground; pen.fillRect(0, 36, 64, 12); pen.fillStyle = extra;
      for (let i = 0; i < 6; i++) {
        const x = (((i * 19 - frame) % 84) + 84) % 84 - 10;
        if (set === 'city') pen.fillRect(x, 16 + (i * 7) % 11, 11, 24); else if (set === 'space') pen.fillRect((i * 23) % 64, (i * 11) % 34, 2, 2);
        else if (set === 'sea') pen.fillRect(x, 44 - ((frame + i * 9) % 44), 2, 2); else if (set === 'meadow') pen.fillRect(x, 40 + (i % 3) * 2, 2, 2);
        else if (set === 'desert') { pen.fillRect(x, 26, 3, 11); pen.fillRect(x - 3, 29, 3, 2); } else pen.fillRect(x, 6, 7, 9);
      }
      const act = Math.floor(frame / 14) % 3, hop = Math.abs(Math.sin(frame * 0.7)) * (act === 1 ? 9 : 3), left = act === 2 ? Math.round(18 + Math.sin(frame) * 3) : 17;
      const s = act === 2 ? 4 : 3, top = Math.round(41 - rows.length * s - hop);
      rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ink[ch]) { pen.fillStyle = ink[ch]; pen.fillRect(left + x * s, top + y * s, s, s); } }));
    } else { pen.fillStyle = '#ee5a36'; pen.fillRect(30, 22, 4, 4); }
    texture.needsUpdate = true;
  };
  draw(0, false);
  return { group: g, draw, canvas };
}

export function phoneProp() {
  const g = new T.Group();
  const p = box(g, 0.34, 0.06, 0.6, DARK, 0, 0.12, 0); p.rotation.y = 0.4;
  const s = box(g, 0.28, 0.02, 0.5, '#bfe9ff', 0, 0.155, 0, 1.2); s.rotation.y = 0.4;
  for (let i = 0; i < 3; i++) box(g, 0.18, 0.02, 0.07, i ? '#ffffff' : '#ee5a36', -0.03 + i * 0.03, 0.17, -0.12 + i * 0.12, 0.6).rotation.y = 0.4;
  return g;
}

/** Furniture that fills a blocked square, one kind per theme. */
export function furniture(theme: Theme, seed: number): T.Group {
  const g = new T.Group(), r = rng(seed + 11);
  if (theme === 'library') {
    box(g, 0.92, 0.86, 0.5, '#5b3420', 0, 0.43, -0.05);
    for (let row = 0; row < 2; row++) for (let i = 0, x = -0.38; x < 0.34 && i < 8; i++) {
      const w = 0.07 + r.next() * 0.05, h = 0.22 + r.next() * 0.1;
      box(g, w, h, 0.3, r.pick(PAINT), x + w / 2, 0.1 + row * 0.4 + h / 2, 0.13); x += w + 0.01;
    }
    for (const y of [0.06, 0.46, 0.86]) box(g, 0.96, 0.05, 0.6, WOOD, 0, y, 0);
  } else if (theme === 'classroom') {
    box(g, 0.9, 0.08, 0.6, '#c98d4e', 0, 0.55, 0);
    for (const x of [-0.38, 0.38]) for (const z of [-0.22, 0.22]) tube(g, 0.03, 0.03, 0.5, '#51625c', x, 0.27, z);
    const n = 2 + r.int(5);
    for (let i = 0; i < n; i++) box(g, 0.32, 0.05, 0.4, r.pick(PAINT), -0.16, 0.62 + i * 0.055, 0).rotation.y = r.next() - 0.5;
    box(g, 0.24, 0.015, 0.32, '#ffffff', 0.22, 0.6, 0.05).rotation.y = 0.3;
  } else if (theme === 'office') {
    box(g, 0.94, 0.55, 0.62, '#b98a5a', 0, 0.28, 0); box(g, 0.56, 0.4, 0.06, DARK, 0, 0.84, -0.1); box(g, 0.48, 0.32, 0.02, r.pick(['#8fd0c2', '#f2b63d', '#9cc3e6']), 0, 0.84, -0.06, 0.8);
    box(g, 0.44, 0.03, 0.16, CREAM, -0.05, 0.57, 0.18); tube(g, 0.06, 0.05, 0.12, r.pick(PAINT), 0.34, 0.62, 0.16);
  } else if (theme === 'kitchen') {
    if (r.next() < 0.4) {
      box(g, 0.84, 1.0, 0.74, '#f6efe0', 0, 0.5, 0); box(g, 0.05, 0.28, 0.05, '#9aa8a2', -0.32, 0.72, 0.39);
      for (let i = 0; i < 3; i++) box(g, 0.2, 0.24, 0.02, r.pick(PAINT), -0.08 + i * 0.16, 0.74 - (i % 2) * 0.25, 0.375);
    } else {
      box(g, 0.94, 0.66, 0.8, '#fff4dc', 0, 0.33, 0); box(g, 0.98, 0.07, 0.84, '#5f6f68', 0, 0.69, 0);
      box(g, 0.5, 0.3, 0.03, '#ffb35c', 0, 0.32, 0.4, 0.8); tube(g, 0.18, 0.16, 0.18, r.pick(PAINT), -0.18, 0.81, 0); tube(g, 0.13, 0.13, 0.1, r.pick(PAINT), 0.24, 0.77, 0.05);
    }
  } else if (theme === 'party') {
    tube(g, 0.44, 0.44, 0.06, CREAM, 0, 0.5, 0); tube(g, 0.42, 0.5, 0.44, r.pick(PAINT), 0, 0.25, 0);
    tube(g, 0.2, 0.2, 0.18, '#f7c1cf', 0, 0.62, 0); tube(g, 0.13, 0.13, 0.14, CREAM, 0, 0.78, 0); ball(g, 0.05, '#d9492b', 0, 0.89, 0);
    if (r.next() < 0.6) { const c = r.pick(PAINT); ball(g, 0.2, c, 0.32, 1.5, 0); tube(g, 0.006, 0.006, 0.8, CREAM, 0.32, 0.95, 0); }
  } else {
    box(g, 0.78, 1.0, 0.6, '#241d1c', 0, 0.5, 0);
    for (const [y, q] of [[0.3, 0.24], [0.74, 0.15]]) { const a = tube(g, q, q, 0.05, '#4d403c', 0, y, 0.3); a.rotation.x = Math.PI / 2; ball(g, q * 0.4, '#e2b04a', 0, y, 0.32); }
    if (r.next() < 0.5) { tube(g, 0.02, 0.02, 0.5, '#c9c2b0', 0, 1.25, 0); ball(g, 0.09, '#c9c2b0', 0, 1.52, 0); }
  }
  g.rotation.y = theme === 'library' || theme === 'office' || theme === 'classroom' ? 0 : r.int(4) * Math.PI / 2;
  return g;
}

/** Decoration for the two back walls. Everything hangs at z = 0 facing +z. */
export function wallPiece(theme: Theme, slot: number): T.Group {
  const g = new T.Group();
  if (slot % 3 === 0) {
    // A window with the night outside.
    box(g, 1.5, 1.5, 0.1, PALETTES[theme].trim, 0, 1.75, 0); box(g, 1.26, 1.26, 0.04, '#16395c', 0, 1.75, 0.05, 0.5);
    ball(g, 0.2, '#fff3c4', 0.28, 2.05, 0.04, 1); box(g, 0.06, 1.26, 0.06, PALETTES[theme].trim, 0, 1.75, 0.08); box(g, 1.26, 0.06, 0.06, PALETTES[theme].trim, 0, 1.75, 0.08);
    for (const s of [-1, 1]) box(g, 0.3, 1.75, 0.1, '#d9492b', s * 0.85, 1.72, 0.1);
  } else if (theme === 'classroom') {
    box(g, 2.2, 1.2, 0.08, WOOD, 0, 1.75, 0); box(g, 2.04, 1.04, 0.05, '#23483f', 0, 1.75, 0.04);
    for (let i = 0; i < 4; i++) box(g, 0.9 - i * 0.15, 0.04, 0.02, CREAM, -0.4, 2.05 - i * 0.2, 0.08);
  } else if (theme === 'stage') {
    for (let i = 0; i < 7; i++) tube(g, 0.17, 0.2, 2.9, i % 2 ? '#c4322b' : '#a3241f', -0.95 + i * 0.32, 1.5, 0.05);
  } else if (theme === 'office') {
    const c = tube(g, 0.46, 0.46, 0.08, DARK, 0, 1.95, 0); c.rotation.x = Math.PI / 2;
    const f = tube(g, 0.39, 0.39, 0.09, CREAM, 0, 1.95, 0.01); f.rotation.x = Math.PI / 2;
    box(g, 0.05, 0.3, 0.03, DARK, 0, 2.07, 0.08); box(g, 0.22, 0.05, 0.03, '#ee5a36', 0.09, 1.95, 0.08);
  } else if (theme === 'party') {
    for (let i = 0; i < 7; i++) { const f = cone(g, 0.16, 0.34, PAINT[i], -1.1 + i * 0.37, 2.25 - Math.sin((i / 6) * Math.PI) * 0.35, 0.04, 3); f.rotation.x = Math.PI; }
  } else if (theme === 'kitchen') {
    box(g, 1.8, 0.08, 0.36, WOOD, 0, 1.55, 0.14);
    for (let i = 0; i < 5; i++) tube(g, 0.13, 0.11, 0.26 + (i % 2) * 0.12, PAINT[(i * 3) % 7], -0.68 + i * 0.34, 1.73 + (i % 2) * 0.05, 0.16);
  } else {
    for (let i = 0; i < 3; i++) { box(g, 0.56, 0.74, 0.06, '#c9973f', -0.75 + i * 0.75, 1.85 + (i % 2) * 0.12, 0); box(g, 0.44, 0.62, 0.05, PAINT[i * 2 + 1], -0.75 + i * 0.75, 1.85 + (i % 2) * 0.12, 0.02); ball(g, 0.1, CREAM, -0.75 + i * 0.75, 1.9 + (i % 2) * 0.12, 0.04); }
  }
  return g;
}

export const TRAP_TINT: Record<Trap, string> = {
  spikes: '#f2b63d', crumble: '#6d6a55', conveyor: '#33433e', teleport: '#0d1714', phone: '#bfe9ff', lane: '#ee5a36', patrol: '#8a3f6b', ice: '#bfe4e8',
};
