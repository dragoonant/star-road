// Small synthesised sounds, one per name in the effects table. Placeholder audio until the audio milestone.
type Voice = { wave: OscillatorType; from: number; to: number; sec: number; gain: number; noise?: boolean };
const VOICES: Record<string, Voice> = {
  hit: { wave: 'triangle', from: 220, to: 110, sec: 0.07, gain: 0.12 },
  heal: { wave: 'sine', from: 520, to: 780, sec: 0.25, gain: 0.12 },
  tick: { wave: 'sine', from: 660, to: 660, sec: 0.04, gain: 0.07 },
  skill: { wave: 'triangle', from: 440, to: 660, sec: 0.12, gain: 0.12 },
  zenith: { wave: 'sawtooth', from: 330, to: 990, sec: 0.45, gain: 0.14 },
  conjunction: { wave: 'sawtooth', from: 220, to: 1320, sec: 0.7, gain: 0.16 },
  omen: { wave: 'square', from: 160, to: 120, sec: 0.5, gain: 0.1 },
  cancel: { wave: 'triangle', from: 880, to: 1760, sec: 0.3, gain: 0.14 },
  special: { wave: 'sawtooth', from: 140, to: 50, sec: 0.6, gain: 0.2 },
  mode: { wave: 'sine', from: 200, to: 400, sec: 0.5, gain: 0.12 },
  down: { wave: 'triangle', from: 300, to: 60, sec: 0.5, gain: 0.14 },
  invoke: { wave: 'sine', from: 392, to: 1176, sec: 0.6, gain: 0.14 },
  deny: { wave: 'square', from: 140, to: 140, sec: 0.08, gain: 0.07 },
  over: { wave: 'sine', from: 392, to: 523, sec: 0.9, gain: 0.14 },
};
let ctx: AudioContext | null = null;
let muted = false;
const last: Record<string, number> = {};

export function setMuted(on: boolean): void { muted = on; }
export function isMuted(): boolean { return muted; }
export function unlockAudio(): void {
  try { ctx ??= new AudioContext(); if (ctx.state === 'suspended') void ctx.resume(); } catch { ctx = null; }
}
export function play(name: string): void {
  const v = VOICES[name];
  if (!v || muted || !ctx || ctx.state !== 'running') return;
  const now = ctx.currentTime;
  if (now - (last[name] ?? -1) < 0.05) return; // do not stack the same sound within 50 ms
  last[name] = now;
  const osc = ctx.createOscillator(), g = ctx.createGain();
  osc.type = v.wave;
  osc.frequency.setValueAtTime(v.from, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(20, v.to), now + v.sec);
  g.gain.setValueAtTime(v.gain, now);
  g.gain.exponentialRampToValueAtTime(0.0005, now + v.sec);
  osc.connect(g).connect(ctx.destination);
  osc.start(now); osc.stop(now + v.sec + 0.02);
}
export const SOUND_NAMES = Object.keys(VOICES);
