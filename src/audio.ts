/** All sound is synthesised, so there are no audio files to load or license. */
let ctx: AudioContext | null = null, master: GainNode, noise: AudioBuffer;
let muted = localStorage.getItem('wys.muted') === '1';

export function wake() {
  if (ctx) { if (ctx.state === 'suspended') void ctx.resume(); return; }
  try { ctx = new AudioContext(); } catch { return; }
  master = ctx.createGain(); master.gain.value = muted ? 0 : 0.5; master.connect(ctx.destination);
  noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted; localStorage.setItem('wys.muted', muted ? '1' : '0');
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.5, ctx.currentTime, 0.02);
  return muted;
}
function tone(f: number, to: number, len: number, vol: number, type: OscillatorType = 'triangle', wait = 0) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + wait, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  o.connect(g).connect(master); o.start(t); o.stop(t + len + 0.02);
}
function hiss(f: number, len: number, vol: number, wait = 0, q = 1) {
  if (!ctx || muted) return;
  const t = ctx.currentTime + wait, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  s.connect(b).connect(g).connect(master); s.start(t, Math.random() * 0.5, len + 0.02);
}
export const sound = {
  step: (panic: number) => { tone(230 + panic * 26, 120, 0.07, 0.25); hiss(1500, 0.03, 0.14); if (panic >= 5) { tone(62, 40, 0.12, 0.5, 'sine'); tone(58, 38, 0.12, 0.35, 'sine', 0.13); } },
  breathe: () => { hiss(500, 0.32, 0.2, 0, 0.7); tone(196, 174, 0.35, 0.09, 'sine'); },
  bump: () => tone(110, 80, 0.06, 0.2),
  land: () => { tone(300 + Math.random() * 180, 130, 0.08, 0.16); hiss(900, 0.05, 0.16); },
  show: () => [392, 523, 659, 784].forEach((f, i) => tone(f, f, 0.16, 0.14, 'square', i * 0.07)),
  phone: () => { tone(880, 660, 0.12, 0.16, 'sine'); tone(440, 220, 0.2, 0.12, 'sine', 0.1); },
  buzz: () => { tone(140, 140, 0.09, 0.16, 'square'); tone(140, 140, 0.09, 0.16, 'square', 0.14); },
  lose: () => { tone(260, 55, 0.35, 0.3, 'sawtooth'); hiss(300, 0.25, 0.4); },
  win: () => [523, 494, 392, 330, 262].forEach((f, i) => tone(f, f * 0.995, 0.7, 0.16, 'sine', i * 0.17)),
  tap: () => tone(420, 300, 0.05, 0.14),
};
