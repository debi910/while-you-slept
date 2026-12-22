import * as T from 'three';
import type { Room } from '../core/sim.js';
import { CELLS, SIZE, xOf, yOf } from '../core/sim.js';
import type { RoomSpec } from '../core/menu.js';
import { INK, PALETTES } from './kit.js';

export interface House { id: string; spec: RoomSpec; seed: number; slot: number; room: Room; ours: boolean; mine: boolean; faced: number; beaten: number }
export const GAP = 11.4;

/** Slot 0 is the centre; later slots spiral outwards, so the neighbourhood grows like a town. */
export function slotXY(slot: number): [number, number] {
  if (!slot) return [0, 0];
  const k = Math.ceil((Math.sqrt(slot + 1) - 1) / 2), side = 2 * k, first = (2 * k - 1) ** 2, i = slot - first, leg = Math.floor(i / side), o = i % side;
  return leg === 0 ? [k, -k + 1 + o] : leg === 1 ? [k - 1 - o, k] : leg === 2 ? [-k, k - 1 - o] : [-k + 1 + o, -k];
}

/** Every room on one map. Instancing keeps hundreds of rooms at about a dozen draw calls. */
export class Neighbourhood {
  readonly group = new T.Group();
  private mark: T.Mesh; private hoverMark: T.Mesh;
  private bodies: T.InstancedMesh; private eyes: T.InstancedMesh; private spots: T.Vector3[] = [];
  constructor(readonly houses: House[]) {
    const n = Math.max(1, houses.length), unit = new T.BoxGeometry(1, 1, 1);
    const std = (glow = 0) => new T.MeshStandardMaterial({ roughness: 0.85, emissive: '#ffffff', emissiveIntensity: glow });
    const make = (count: number, g: T.BufferGeometry = unit, m: T.Material = std()) => {
      const i = new T.InstancedMesh(g, m, count); i.count = 0; i.frustumCulled = false; i.receiveShadow = true; this.group.add(i); return i;
    };
    const slabs = make(n * 3), tiles = make(n * CELLS), blocks = make(n * CELLS), beds = make(n * 3), stitches = make(n * 14, unit, new T.MeshStandardMaterial({ color: '#ee5a36', roughness: 0.8 }));
    const glow = make(n * 2, new T.SphereGeometry(0.34, 12, 10), new T.MeshBasicMaterial({ color: '#ffffff' }));
    this.bodies = make(n, new T.SphereGeometry(0.62, 16, 12)); this.eyes = make(n * 2, new T.SphereGeometry(0.16, 10, 8), new T.MeshBasicMaterial({ color: '#fff3d6' }));
    const m = new T.Matrix4(), q = new T.Quaternion(), col = new T.Color();
    const put = (i: T.InstancedMesh, x: number, y: number, z: number, w: number, h: number, d: number, c?: string, shade = 0) => {
      m.compose(new T.Vector3(x, y, z), q, new T.Vector3(w, h, d)); i.setMatrixAt(i.count, m);
      if (c) i.setColorAt(i.count, col.set(c).offsetHSL(0, 0, shade));
      i.count++;
    };
    const used = new Set(houses.map((h) => slotXY(h.slot).join()));
    for (const h of houses) {
      const [gx, gz] = slotXY(h.slot), ox = gx * GAP, oz = gz * GAP, p = PALETTES[h.spec.theme], half = (SIZE - 1) / 2;
      put(slabs, ox, -0.5, oz, SIZE + 0.8, 0.7, SIZE + 0.8, h.mine ? '#ee5a36' : p.base);
      put(slabs, ox, 0.8, oz - half - 0.55, SIZE + 0.4, 1.9, 0.22, p.wall); put(slabs, ox - half - 0.55, 0.8, oz, 0.22, 1.9, SIZE + 0.4, p.side);
      for (let c = 0; c < CELLS; c++) {
        const x = ox + xOf(c) - half, z = oz + yOf(c) - half;
        put(tiles, x, -0.13, z, 0.95, 0.24, 0.95, (xOf(c) + yOf(c)) % 2 ? p.a : p.b, ((c * 37) % 7 - 3) * 0.006);
        if (h.room.walls[c]) put(blocks, x, 0.35, z, 0.84, 0.72, 0.7, p.trim, -0.12 + ((c * 13) % 5) * 0.03);
      }
      const b = [ox + xOf(h.room.bed) - half, oz + yOf(h.room.bed) - half];
      put(beds, b[0], 0.2, b[1], 0.94, 0.4, 0.94, '#f6e9cf'); put(beds, b[0], 0.36, b[1] + 0.15, 0.96, 0.2, 0.6, '#3d6fa3');
      const tv = [ox + xOf(h.room.tv) - half, oz + yOf(h.room.tv) - half]; put(beds, tv[0], 0.4, tv[1], 0.8, 0.8, 0.5, '#d9492b');
      put(glow, b[0], 1.35, b[1], 1, 1, 1, '#ffd98a'); put(glow, tv[0], 0.5, tv[1] + 0.2, 0.7, 0.7, 0.5, '#9fdcf0');
      this.spots.push(new T.Vector3(ox + xOf(h.room.worry) - half, 0.62, oz + yOf(h.room.worry) - half)); this.bodies.setColorAt(this.spots.length - 1, col.set(INK[h.spec.worry.colour]));
      if (used.has([gx + 1, gz].join())) for (let i = -3; i <= 3; i++) put(stitches, ox + GAP / 2, -0.02, oz + i * 1.25, 1.9, 0.14, 0.2);
      if (used.has([gx, gz + 1].join())) for (let i = -3; i <= 3; i++) put(stitches, ox + i * 1.25, -0.02, oz + GAP / 2, 0.2, 0.14, 1.9);
    }
    this.bodies.count = this.spots.length; this.eyes.count = this.spots.length * 2;
    const frame = (c: string) => { const f = new T.Mesh(new T.BoxGeometry(SIZE + 1.7, 0.3, SIZE + 1.7), new T.MeshBasicMaterial({ color: c })); f.position.y = -0.75; f.visible = false; this.group.add(f); return f; };
    this.mark = frame('#ee5a36'); this.hoverMark = frame('#ffd98a');
    this.group.position.y = -200; this.group.visible = false;
  }
  at(slot: number) { const [x, z] = slotXY(slot); return new T.Vector3(x * GAP, 0, z * GAP); }
  pick(ray: T.Raycaster): House | null {
    const hit = ray.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), 0), new T.Vector3());
    if (!hit) return null;
    const gx = Math.round(hit.x / GAP), gz = Math.round(hit.z / GAP);
    return this.houses.find((h) => { const [x, z] = slotXY(h.slot); return x === gx && z === gz; }) ?? null;
  }
  highlight(hover: House | null, mine: House | null) {
    for (const [m, h] of [[this.hoverMark, hover], [this.mark, mine]] as const) { m.visible = !!h; if (h) { const p = this.at(h.slot); m.position.set(p.x, -0.75, p.z); } }
  }
  update(time: number) {
    const m = new T.Matrix4(), q = new T.Quaternion(), one = new T.Vector3(1, 1, 1);
    this.spots.forEach((s, i) => {
      const y = s.y + Math.abs(Math.sin(time * 1.6 + i)) * 0.25;
      this.bodies.setMatrixAt(i, m.compose(new T.Vector3(s.x, y, s.z), q, one));
      for (const k of [0, 1]) this.eyes.setMatrixAt(i * 2 + k, m.compose(new T.Vector3(s.x - 0.2 + k * 0.42, y + 0.22, s.z + 0.52), q, one));
    });
    this.bodies.instanceMatrix.needsUpdate = this.eyes.instanceMatrix.needsUpdate = true;
  }
  show(on: boolean) { this.group.visible = on; this.group.position.y = on ? 0 : -200; }
  dispose() { this.group.removeFromParent(); this.group.traverse((o) => { if (o instanceof T.InstancedMesh) o.dispose(); }); }
}
