// Tiny WebAudio synth: SFX + per-character "talk blips" — no asset files, zero loading, routable to a chosen output device.
import { settings } from '../settings';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;

export function audioCtx(): AudioContext {
  if (!ctx) {
    ctx = new AudioContext();
    master = ctx.createGain(); master.connect(ctx.destination);
    applyVolume(); void applySink();
  }
  if (ctx.state === 'suspended') void ctx.resume();
  return ctx;
}
export function applyVolume() { if (master) master.gain.value = settings.master; }
/** Route output to the chosen speaker (Chromium: AudioContext.setSinkId). */
export async function applySink(): Promise<boolean> {
  const c = ctx as (AudioContext & { setSinkId?: (id: string) => Promise<void> }) | null;
  if (!c || !c.setSinkId) return false;
  try { await c.setSinkId(settings.speakerId === 'default' ? '' : settings.speakerId); return true; } catch { return false; }
}

function tone(freq: number, dur: number, type: OscillatorType, vol: number, slideTo?: number, delay = 0) {
  const c = audioCtx(); const t = c.currentTime + delay;
  const o = c.createOscillator(); const g = c.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(vol * settings.sfx, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g); g.connect(master!); o.start(t); o.stop(t + dur + 0.02);
}
export const sfx = {
  jump: () => tone(300, 0.14, 'square', 0.12, 620),
  land: () => tone(120, 0.07, 'triangle', 0.15, 60),
  hit: () => { tone(200, 0.12, 'sawtooth', 0.2, 60); },
  swing: () => tone(500, 0.08, 'square', 0.08, 250),
  hurt: () => { tone(260, 0.25, 'sawtooth', 0.22, 80); },
  pickup: () => { tone(660, 0.08, 'square', 0.12); tone(990, 0.12, 'square', 0.12, undefined, 0.07); },
  select: () => tone(520, 0.05, 'square', 0.08),
  confirm: () => { tone(440, 0.06, 'square', 0.1); tone(660, 0.08, 'square', 0.1, undefined, 0.06); },
  checkpoint: () => { [523, 659, 784].forEach((f, i) => tone(f, 0.12, 'triangle', 0.14, undefined, i * 0.08)); },
  blip: (pitch: number) => tone(pitch * (0.92 + Math.random() * 0.16), 0.05, 'square', 0.05),
};
