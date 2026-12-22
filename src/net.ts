import { build } from './core/generate.js';
import { builtin, STARTERS } from './core/builtin.js';
import { sanitize, type RoomSpec } from './core/menu.js';
import type { House } from './render/neighbourhood.js';

/**
 * The publishable key is meant to be public: row level security (see
 * supabase/schema.sql) only lets it read rooms and add rooms and runs.
 */
const URL_ = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const KEY = import.meta.env.VITE_SUPABASE_KEY as string | undefined;
/** Set for the GitHub Pages copy, which has no server and so no live AI. */
export const noAI = import.meta.env.VITE_NO_AI === '1';
export const online = !!(URL_ && KEY);
if (!online) console.info('Shared map is off:', import.meta.env.VITE_MAP_PROBLEM);

async function rest(path: string, init: RequestInit = {}) {
  if (!online) throw new Error('offline');
  const r = await fetch(`${URL_}/rest/v1/${path}`, { ...init, signal: AbortSignal.timeout(7000), headers: { apikey: KEY!, 'content-type': 'application/json', ...init.headers } });
  if (!r.ok) throw Object.assign(new Error(`status ${r.status}`), { status: r.status });
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}

export interface Designed { spec: RoomSpec; by: string; live: boolean; care?: boolean }
export async function design(worry: string): Promise<Designed> {
  if (noAI) return { spec: builtin(worry), by: 'the built-in builder', live: false };
  try {
    const r = await fetch('/api/build', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ worry }), signal: AbortSignal.timeout(24000) });
    const j = await r.json();
    if (j.care) return { spec: builtin(worry), by: '', live: false, care: true };
    if (!r.ok || !j.spec) throw new Error('no room');
    return { spec: sanitize(j.spec), by: String(j.by), live: !!j.live };
  } catch { return { spec: builtin(worry), by: 'the built-in builder', live: false }; }
}

const read = <T>(k: string, or: T): T => { try { return JSON.parse(localStorage.getItem('wys.' + k) ?? '') as T; } catch { return or; } };
const write = (k: string, v: unknown) => { try { localStorage.setItem('wys.' + k, JSON.stringify(v)); } catch { /* private mode */ } };
export const store = { read, write };

export interface Mine { id: string; name: string; spec: RoomSpec; seed: number; slot: number; at: number; seen: number }
export const mine = () => read<Mine[]>('mine', []);

interface Row { id: string; spec: unknown; seed: number; slot: number; faced?: number; beaten?: number }
/** Our starter rooms take the first slots; players' rooms grow around them. */
export async function neighbourhood(): Promise<{ houses: House[]; shared: boolean }> {
  const own = mine(), ids = new Set(own.map((m) => m.id));
  const make = (id: string, spec: RoomSpec, seed: number, slot: number, ours: boolean, row?: Row): House =>
    ({ id, spec, seed, slot, room: build(spec, seed).room, ours, mine: ids.has(id), faced: row?.faced ?? 0, beaten: row?.beaten ?? 0 });
  let rows: Row[] = [], shared = false;
  try { rows = await rest('town?select=*&order=slot.asc&limit=200'); shared = true; } catch { /* show what we have */ }
  const stats = new Map(rows.map((r) => [r.id, r]));
  const houses = STARTERS.map((s, i) => make(`starter-${i}`, builtin(s.worry), s.seed, i, true, stats.get(`starter-${i}`)));
  for (const r of rows) if (r.slot >= STARTERS.length) try { houses.push(make(r.id, sanitize(r.spec), r.seed, r.slot, false, r)); } catch { /* skip a broken row */ }
  for (const m of own) if (!stats.has(m.id)) houses.push(make(m.id, sanitize(m.spec), m.seed, freeSlot(houses.map((h) => h.slot)), false));
  return { houses, shared };
}
function freeSlot(taken: number[]) { const t = new Set(taken); let s = STARTERS.length; while (t.has(s)) s++; return s; }

/** Leaves a room in the neighbourhood. If someone takes the plot first, the next one is tried. */
export async function leave(spec: RoomSpec, seed: number): Promise<{ id: string; shared: boolean }> {
  const id = crypto.randomUUID(), clean: RoomSpec = { ...spec, ruleBecause: '', traps: spec.traps.map((t) => ({ ...t, because: '' })) };
  let slot = STARTERS.length, shared = false;
  try {
    for (let i = 0; i < 6 && !shared; i++) {
      const top = await rest('rooms?select=slot&order=slot.desc&limit=1');
      slot = Math.max(STARTERS.length, (top[0]?.slot ?? 0) + 1 + i);
      try { await rest('rooms', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ id, spec: clean, seed, slot }) }); shared = true; }
      catch (e) { if ((e as { status?: number }).status !== 409) throw e; }
    }
  } catch { /* kept on this device only */ }
  write('mine', [...mine(), { id, name: spec.name, spec: clean, seed, slot, at: Date.now(), seen: Date.now() }].slice(-12));
  return { id, shared };
}

export function record(roomId: string, won: boolean, steps: number, cause: string) {
  void rest('runs', { method: 'POST', headers: { prefer: 'return=minimal' }, body: JSON.stringify({ room_id: roomId, won, steps, cause: cause || null }) }).catch(() => {});
}

export interface Report { room: Mine; faced: number; beaten: number; best: number | null; cause: string }
/** Real numbers only: runs other people played in your newest room since you last looked. */
export async function report(): Promise<Report | null> {
  const list = mine(); if (!list.length || !online) return null;
  for (const room of [...list].reverse()) {
    try {
      const runs = await rest(`runs?select=won,steps,cause&room_id=eq.${room.id}&created_at=gt.${new Date(room.seen).toISOString()}&limit=1000`) as { won: boolean; steps: number; cause: string | null }[];
      if (!runs.length) continue;
      const won = runs.filter((r) => r.won), count = new Map<string, number>();
      runs.forEach((r) => { if (r.cause) count.set(r.cause, (count.get(r.cause) ?? 0) + 1); });
      return { room, faced: runs.length, beaten: won.length, best: won.length ? Math.min(...won.map((r) => r.steps)) : null, cause: [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '' };
    } catch { return null; }
  }
  return null;
}
export const markSeen = () => write('mine', mine().map((m) => ({ ...m, seen: Date.now() })));

/** A room fits in its own link, so sharing works even without the database. */
export function toLink(spec: RoomSpec, seed: number) {
  const clean = { ...spec, ruleBecause: '', traps: spec.traps.map((t) => ({ ...t, because: '' })) };
  const bytes = new TextEncoder().encode(JSON.stringify([clean, seed]));
  return `${location.origin}${location.pathname}#r=${btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}
export function fromLink(hash: string): { spec: RoomSpec; seed: number } | null {
  const code = /^#r=([\w-]{20,6000})$/.exec(hash)?.[1]; if (!code) return null;
  try {
    const raw = atob(code.replace(/-/g, '+').replace(/_/g, '/')), [spec, seed] = JSON.parse(new TextDecoder().decode(Uint8Array.from(raw, (c) => c.charCodeAt(0))));
    return { spec: sanitize(spec), seed: Number(seed) >>> 0 };
  } catch { return null; }
}
