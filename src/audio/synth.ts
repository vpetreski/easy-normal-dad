// Runtime SFX synthesis: every SfxId as a tiny WebAudio recipe (no files, instant, works the same in an
// OfflineAudioContext). Soft and cartoony: sines, triangles, filtered noise, gentle FM bells; nothing harsh.
// The palette sits in F major, the music's key, so pickups and jingles never clash with the score.
import type { SfxId } from '../contracts';

export interface Voice {
  ctx: BaseAudioContext;
  out: AudioNode; // per-sound gain/pan, connected to the SFX bus
  t: number; // start time on the context clock
  p: number; // pitch factor (jitter x opts.pitch)
  v: number; // variant 0..2
  rnd: () => number; // seeded, so offline replays sound identical
  noise: AudioBuffer;
}

// note frequencies (F major palette)
export const N = {
  C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, Bb4: 466.16, B4: 493.88,
  C5: 523.25, D5: 587.33, E5: 659.26, F5: 698.46, G5: 783.99, A5: 880.0, Bb5: 932.33, C6: 1046.5,
  D6: 1174.66, E6: 1318.51, F6: 1396.91, G6: 1567.98, A6: 1760.0, C7: 2093.0,
} as const;

/** A seeded PRNG (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function makeNoise(ctx: BaseAudioContext, seconds = 2): AudioBuffer {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = buf.getChannelData(0);
  const r = rng(1234);
  for (let i = 0; i < len; i++) d[i] = r() * 2 - 1;
  return buf;
}

// ───────────────────────────── primitives

interface ToneOpts {
  type?: OscillatorType;
  gain?: number;
  attack?: number;
  decay?: number; // exponential-ish decay time to silence after attack
  hold?: number; // seconds at peak before decay
  glideTo?: number;
  glideTime?: number;
  vibHz?: number;
  vibCents?: number;
  lowpass?: number;
  q?: number;
  delay?: number;
}

export function tone(v: Voice, freq: number, o: ToneOpts = {}): void {
  const { ctx } = v;
  const t0 = v.t + (o.delay ?? 0);
  const attack = o.attack ?? 0.005, hold = o.hold ?? 0, decay = o.decay ?? 0.2, peak = o.gain ?? 0.3;
  const end = t0 + attack + hold + decay;
  const osc = ctx.createOscillator();
  osc.type = o.type ?? 'sine';
  osc.frequency.setValueAtTime(freq, t0);
  if (o.glideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.glideTo), t0 + (o.glideTime ?? attack + hold + decay));
  if (o.vibHz) {
    const lfo = ctx.createOscillator();
    const depth = ctx.createGain();
    lfo.frequency.value = o.vibHz;
    depth.gain.value = o.vibCents ?? 30;
    lfo.connect(depth).connect(osc.detune);
    lfo.start(t0);
    lfo.stop(end + 0.05);
  }
  const g = ctx.createGain();
  g.gain.value = 0; // silent until t0: a source may start a sample before the automation does
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + attack);
  g.gain.setValueAtTime(peak, t0 + attack + hold);
  g.gain.setTargetAtTime(0.0001, t0 + attack + hold, decay / 4);
  let node: AudioNode = osc;
  if (o.lowpass) {
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = o.lowpass;
    f.Q.value = o.q ?? 0.7;
    node.connect(f);
    node = f;
  }
  node.connect(g).connect(v.out);
  osc.start(t0);
  osc.stop(end + 0.05);
}

interface NoiseOpts {
  gain?: number;
  attack?: number;
  decay?: number;
  hold?: number;
  type?: BiquadFilterType;
  freq?: number;
  freqTo?: number;
  q?: number;
  delay?: number;
  rate?: number;
}

export function noise(v: Voice, o: NoiseOpts = {}): void {
  const { ctx } = v;
  const t0 = v.t + (o.delay ?? 0);
  const attack = o.attack ?? 0.005, hold = o.hold ?? 0, decay = o.decay ?? 0.15, peak = o.gain ?? 0.3;
  const dur = attack + hold + decay;
  const src = ctx.createBufferSource();
  src.buffer = v.noise;
  src.playbackRate.value = o.rate ?? 1;
  const f = ctx.createBiquadFilter();
  f.type = o.type ?? 'bandpass';
  f.frequency.value = o.freq ?? 1000;
  f.frequency.setValueAtTime(o.freq ?? 1000, t0);
  if (o.freqTo) f.frequency.exponentialRampToValueAtTime(o.freqTo, t0 + dur);
  f.Q.value = o.q ?? 1;
  const g = ctx.createGain();
  g.gain.value = 0; // silent until t0: a source may start a sample before the automation does
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + attack);
  g.gain.setValueAtTime(peak, t0 + attack + hold);
  g.gain.setTargetAtTime(0.0001, t0 + attack + hold, decay / 4);
  src.connect(f).connect(g).connect(v.out);
  const offset = v.rnd() * Math.max(0, v.noise.duration - dur - 0.1);
  src.start(t0, offset);
  src.stop(t0 + dur + 0.1);
}

/** A soft FM bell / marimba: ratio 1 = mellow, 3.5 = bell, 4 = glock. */
export function bell(v: Voice, freq: number, o: { gain?: number; decay?: number; ratio?: number; index?: number; delay?: number } = {}): void {
  const { ctx } = v;
  const t0 = v.t + (o.delay ?? 0);
  const decay = o.decay ?? 0.6, peak = o.gain ?? 0.2;
  const car = ctx.createOscillator();
  const mod = ctx.createOscillator();
  const mg = ctx.createGain();
  car.frequency.value = freq;
  mod.frequency.value = freq * (o.ratio ?? 3.5);
  mg.gain.setValueAtTime(freq * (o.index ?? 1.2), t0);
  mg.gain.setTargetAtTime(0, t0, decay / 5);
  mod.connect(mg).connect(car.frequency);
  const g = ctx.createGain();
  g.gain.value = 0; // silent until t0: a source may start a sample before the automation does
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(peak, t0 + 0.004);
  g.gain.setTargetAtTime(0.0001, t0 + 0.004, decay / 4);
  car.connect(g).connect(v.out);
  car.start(t0);
  mod.start(t0);
  car.stop(t0 + decay + 0.1);
  mod.stop(t0 + decay + 0.1);
}

/** A plucked string: a bright sawtooth whose low-pass closes quickly. */
function pluck(v: Voice, freq: number, delay = 0, gain = 0.16): void {
  const { ctx } = v;
  const t0 = v.t + delay;
  const osc = ctx.createOscillator();
  osc.type = 'sawtooth';
  osc.frequency.value = freq;
  const f = ctx.createBiquadFilter();
  f.type = 'lowpass';
  f.Q.value = 2;
  f.frequency.setValueAtTime(freq * 8, t0);
  f.frequency.setTargetAtTime(freq * 1.2, t0, 0.08);
  const g = ctx.createGain();
  g.gain.value = 0; // silent until t0: a source may start a sample before the automation does
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.linearRampToValueAtTime(gain, t0 + 0.003);
  g.gain.setTargetAtTime(0.0001, t0 + 0.003, 0.18);
  osc.connect(f).connect(g).connect(v.out);
  osc.start(t0);
  osc.stop(t0 + 1.0);
}

const pickOf = <T>(v: Voice, xs: readonly T[]): T => xs[v.v % xs.length]!;

// ───────────────────────────── the recipes

type Recipe = (v: Voice) => void;

export const SFX: Record<SfxId, Recipe> = {
  step: (v) => {
    noise(v, { type: 'lowpass', freq: 380 * v.p, q: 0.8, gain: 0.22, attack: 0.004, decay: 0.07 });
    tone(v, pickOf(v, [95, 105, 88]) * v.p, { gain: 0.12, decay: 0.06, glideTo: 60 * v.p });
  },
  dash: (v) => {
    noise(v, { type: 'bandpass', freq: 500 * v.p, freqTo: 2600 * v.p, q: 1.6, gain: 0.6, attack: 0.04, decay: 0.2 });
    noise(v, { type: 'bandpass', freq: 1200 * v.p, freqTo: 4200 * v.p, q: 3, gain: 0.15, attack: 0.03, decay: 0.15, delay: 0.02 });
  },
  bump: (v) => {
    tone(v, 170 * v.p, { gain: 0.28, decay: 0.16, glideTo: 75 * v.p, glideTime: 0.12 });
    noise(v, { type: 'lowpass', freq: 600, gain: 0.18, decay: 0.08 });
    tone(v, pickOf(v, [320, 360, 300]) * v.p, { gain: 0.06, decay: 0.25, vibHz: 18, vibCents: 80, delay: 0.02 });
  },
  coin: (v) => {
    const [a, b] = pickOf(v, [[N.C6, N.F6], [N.A5, N.D6], [N.C6, N.G6]] as const);
    bell(v, a * v.p, { gain: 0.14, decay: 0.16, ratio: 2, index: 0.6 });
    bell(v, b * v.p, { gain: 0.16, decay: 0.42, ratio: 2, index: 0.6, delay: 0.07 });
  },
  button: (v) => {
    const notes = pickOf(v, [[N.A5, N.D6], [N.F5, N.C6], [N.G5, N.D6]] as const);
    notes.forEach((f, i) => bell(v, f * v.p, { gain: 0.2, decay: 0.3, ratio: 4, index: 0.35, delay: i * 0.06 }));
    tone(v, notes[1] * 2 * v.p, { gain: 0.03, decay: 0.15, delay: 0.06 });
  },
  brick: (v) => {
    // plastic clack and a little "ouch"-y boing up: a pickup that also works as stepping on one
    noise(v, { type: 'bandpass', freq: 2400 * v.p, q: 4, gain: 0.25, decay: 0.05 });
    noise(v, { type: 'bandpass', freq: 3300 * v.p, q: 5, gain: 0.16, decay: 0.04, delay: 0.035 });
    tone(v, pickOf(v, [N.C5, N.D5, N.A4]) * v.p, { type: 'triangle', gain: 0.16, decay: 0.2, glideTo: N.F5 * v.p, glideTime: 0.1, delay: 0.03 });
  },
  pick: (v) => {
    const chord = pickOf(v, [[N.F4, N.C5, N.F5, N.A5], [N.G4, N.D5, N.G5, N.Bb5], [N.A4, N.E5, N.A5, N.C6]] as const);
    chord.forEach((f, i) => pluck(v, f * v.p, i * 0.022, 0.1));
  },
  massage: (v) => {
    [N.F5, N.A5, N.C6, N.F6, N.A6].forEach((f, i) => bell(v, f * v.p, { gain: 0.11, decay: 1.6, ratio: 3.5, index: 0.5, delay: i * 0.09 }));
    tone(v, N.F4 * v.p, { gain: 0.07, attack: 0.3, hold: 0.4, decay: 1.2, vibHz: 4, vibCents: 8 });
    tone(v, N.C5 * v.p, { gain: 0.05, attack: 0.3, hold: 0.4, decay: 1.2, vibHz: 4.4, vibCents: 8 });
  },
  snore: (v) => {
    // inhale: a rising nasal buzz; exhale: a whistle and bubbles
    noise(v, { type: 'bandpass', freq: 350 * v.p, freqTo: 900 * v.p, q: 2, gain: 0.16, attack: 0.5, decay: 0.25 });
    tone(v, 70 * v.p, { type: 'sawtooth', gain: 0.07, attack: 0.4, hold: 0.2, decay: 0.2, lowpass: 400, vibHz: 22, vibCents: 120 });
    tone(v, 1300 * v.p, { gain: 0.04, attack: 0.15, hold: 0.25, decay: 0.3, glideTo: 900 * v.p, delay: 0.85 });
    for (let i = 0; i < 3; i++) tone(v, (500 + v.rnd() * 300) * v.p, { gain: 0.06, decay: 0.05, glideTo: 900 * v.p, delay: 1.0 + i * 0.12 + v.rnd() * 0.04 });
  },
  machineAlert: (v) => {
    for (let i = 0; i < 2; i++) {
      tone(v, 988 * v.p, { type: 'square', lowpass: 2600, gain: 0.09, attack: 0.004, hold: 0.07, decay: 0.05, delay: i * 0.16 });
      tone(v, 740 * v.p, { type: 'square', lowpass: 2200, gain: 0.08, attack: 0.004, hold: 0.06, decay: 0.05, delay: i * 0.16 + 0.08 });
    }
    noise(v, { type: 'highpass', freq: 3000, gain: 0.04, decay: 0.06 });
  },
  machineCharge: (v) => {
    tone(v, 140 * v.p, { type: 'sawtooth', gain: 0.12, attack: 0.6, decay: 0.22, glideTo: 900 * v.p, glideTime: 0.75, lowpass: 2000, q: 4, vibHz: 14, vibCents: 60 });
    noise(v, { type: 'bandpass', freq: 200, freqTo: 1500, q: 3, gain: 0.08, attack: 0.6, decay: 0.15 });
    tone(v, 55 * v.p, { gain: 0.16, attack: 0.5, decay: 0.3, vibHz: 9, vibCents: 400 });
  },
  machineSpin: (v) => {
    tone(v, 260 * v.p, { type: 'sawtooth', gain: 0.1, attack: 0.05, hold: 0.55, decay: 0.3, lowpass: 1400, q: 3, vibHz: 24, vibCents: 160 });
    noise(v, { type: 'bandpass', freq: 900 * v.p, freqTo: 1800 * v.p, q: 1.4, gain: 0.22, attack: 0.05, hold: 0.5, decay: 0.3 });
    tone(v, 70 * v.p, { gain: 0.18, attack: 0.03, hold: 0.6, decay: 0.25, vibHz: 12, vibCents: 300 });
  },
  machineThud: (v) => {
    tone(v, 95 * v.p, { gain: 0.42, decay: 0.38, glideTo: 38, glideTime: 0.3 });
    noise(v, { type: 'lowpass', freq: 900, gain: 0.3, decay: 0.18 });
    bell(v, pickOf(v, [211, 197, 233]) * v.p, { gain: 0.07, decay: 0.5, ratio: 2.76, index: 2, delay: 0.01 });
    for (let i = 0; i < 3; i++) noise(v, { type: 'bandpass', freq: 1800 + v.rnd() * 1500, q: 6, gain: 0.05, decay: 0.04, delay: 0.12 + i * 0.07 });
  },
  machineLose: (v) => {
    [N.C5, N.A4, N.F4].forEach((f, i) => tone(v, f * v.p, { type: 'square', lowpass: 1600, gain: 0.08, attack: 0.01, hold: 0.1, decay: 0.08, glideTo: f * 0.94 * v.p, delay: i * 0.2 }));
    tone(v, N.E4 * v.p, { type: 'square', lowpass: 1200, gain: 0.07, attack: 0.01, hold: 0.25, decay: 0.3, glideTo: N.C4 * v.p, delay: 0.6 });
  },
  dryerWake: (v) => {
    tone(v, 60 * v.p, { type: 'sawtooth', gain: 0.12, attack: 0.5, hold: 0.2, decay: 0.3, glideTo: 120 * v.p, glideTime: 0.6, lowpass: 500 });
    noise(v, { type: 'bandpass', freq: 500, freqTo: 1100, q: 1, gain: 0.08, attack: 0.5, decay: 0.3 });
    bell(v, N.A5 * v.p, { gain: 0.1, decay: 0.7, ratio: 3, index: 0.6, delay: 0.55 });
  },
  hide: (v) => {
    noise(v, { type: 'bandpass', freq: 1800 * v.p, freqTo: 450 * v.p, q: 1.2, gain: 0.4, attack: 0.02, decay: 0.2 });
    tone(v, 420 * v.p, { gain: 0.1, decay: 0.1, glideTo: 180 * v.p, delay: 0.14 });
  },
  unhide: (v) => {
    noise(v, { type: 'bandpass', freq: 450 * v.p, freqTo: 1800 * v.p, q: 1.2, gain: 0.36, attack: 0.08, decay: 0.12 });
    tone(v, 260 * v.p, { gain: 0.1, decay: 0.09, glideTo: 620 * v.p, delay: 0.1 });
  },
  sniff: (v) => {
    // two quick nasal sniffs, then a soft ping whose pitch follows closeness
    for (let i = 0; i < 2; i++) noise(v, { type: 'bandpass', freq: 2600 + 900 * i, freqTo: 4200, q: 2.5, gain: 0.09, attack: 0.03, decay: 0.05, delay: i * 0.09 });
    tone(v, 520 * v.p, { gain: 0.11, decay: 0.28, delay: 0.17 });
    tone(v, 1040 * v.p, { gain: 0.03, decay: 0.15, delay: 0.17 });
  },
  slip: (v) => {
    tone(v, 1400 * v.p, { type: 'triangle', gain: 0.12, attack: 0.02, decay: 0.45, glideTo: 260 * v.p, glideTime: 0.42, vibHz: 7, vibCents: 30 });
    noise(v, { type: 'bandpass', freq: 1400, freqTo: 700, q: 1.5, gain: 0.12, decay: 0.3, delay: 0.05 });
    for (let i = 0; i < 3; i++) tone(v, (600 + v.rnd() * 500) * v.p, { gain: 0.05, decay: 0.05, glideTo: 1200 * v.p, delay: 0.25 + i * 0.06 });
  },
  clapper: (v) => {
    noise(v, { type: 'bandpass', freq: 1700 * v.p, q: 1.4, gain: 0.5, attack: 0.001, decay: 0.07 });
    noise(v, { type: 'lowpass', freq: 5000, gain: 0.18, attack: 0.001, decay: 0.03 });
    tone(v, 620 * v.p, { type: 'triangle', gain: 0.12, attack: 0.001, decay: 0.06 });
    noise(v, { type: 'bandpass', freq: 1200 * v.p, q: 3, gain: 0.08, decay: 0.12, delay: 0.03 });
  },
  prompt: (v) => {
    tone(v, N.E5 * v.p, { type: 'triangle', gain: 0.14, decay: 0.12 });
    tone(v, N.A5 * v.p, { type: 'triangle', gain: 0.16, decay: 0.3, delay: 0.09 });
    tone(v, N.A6 * v.p, { gain: 0.03, decay: 0.2, delay: 0.09 });
  },
  promptYes: (v) => {
    [N.F5, N.A5, N.C6].forEach((f, i) => bell(v, f * v.p, { gain: 0.15, decay: 0.35, ratio: 2, index: 0.4, delay: i * 0.055 }));
  },
  promptNo: (v) => {
    tone(v, N.D5 * v.p, { type: 'square', lowpass: 1400, gain: 0.09, attack: 0.01, hold: 0.08, decay: 0.06 });
    tone(v, N.A4 * v.p, { type: 'square', lowpass: 1100, gain: 0.09, attack: 0.01, hold: 0.14, decay: 0.12, glideTo: N.G4 * v.p, delay: 0.14 });
  },
  pizza: (v) => {
    noise(v, { type: 'bandpass', freq: 500, freqTo: 900, q: 6, gain: 0.12, attack: 0.08, decay: 0.2 });
    tone(v, 160, { type: 'sawtooth', gain: 0.05, attack: 0.05, hold: 0.12, decay: 0.08, lowpass: 700, vibHz: 30, vibCents: 200 });
    [N.C5, N.F5, N.A5].forEach((f, i) => bell(v, f * v.p, { gain: 0.1, decay: 0.4, ratio: 1, index: 0.8, delay: 0.3 + i * 0.07 }));
  },
  door: (v) => {
    tone(v, 180 * v.p, { type: 'sawtooth', gain: 0.07, attack: 0.1, hold: 0.25, decay: 0.15, glideTo: 290 * v.p, lowpass: 900, q: 6, vibHz: 37, vibCents: 250 });
    noise(v, { type: 'bandpass', freq: 2200, q: 5, gain: 0.18, decay: 0.03, delay: 0.5 });
    [N.F5, N.C6, N.F6].forEach((f, i) => bell(v, f * v.p, { gain: 0.11, decay: 0.8, ratio: 3.5, index: 0.5, delay: 0.55 + i * 0.08 }));
  },
  reunion: (v) => {
    const harp = [N.F4, N.A4, N.C5, N.F5, N.A5, N.C6, N.F6, N.A6];
    harp.forEach((f, i) => pluck(v, f * v.p, i * 0.05, 0.07));
    [N.F5, N.A5, N.C6].forEach((f) => bell(v, f * v.p, { gain: 0.09, decay: 2.0, ratio: 3.5, index: 0.4, delay: 0.45 }));
    tone(v, N.F4 * v.p, { gain: 0.08, attack: 0.4, hold: 0.6, decay: 1.4, vibHz: 5, vibCents: 10, delay: 0.3 });
  },
  levelClear: (v) => {
    const seq = [N.C5, N.F5, N.A5, N.C6];
    seq.forEach((f, i) => bell(v, f * v.p, { gain: 0.15, decay: 0.3, ratio: 2, index: 0.5, delay: i * 0.1 }));
    [N.F5, N.A5, N.C6, N.F6].forEach((f) => bell(v, f * v.p, { gain: 0.09, decay: 1.3, ratio: 2, index: 0.4, delay: 0.45 }));
    tone(v, N.F4 * v.p, { type: 'triangle', gain: 0.1, attack: 0.02, hold: 0.3, decay: 0.8, delay: 0.45 });
  },
  gameOver: (v) => {
    // the sad trombone: wah, wah, wah, waaah
    const notes = [N.Bb4 / 2, N.A4 / 2, (N.A4 / 2) * 0.944, N.G4 / 2];
    notes.forEach((f, i) => {
      const last = i === 3;
      tone(v, f * v.p, { type: 'sawtooth', lowpass: 900, q: 3, gain: 0.13, attack: 0.04, hold: last ? 0.7 : 0.22, decay: last ? 0.5 : 0.08, vibHz: last ? 6 : 0, vibCents: 35, delay: i * 0.38 });
    });
  },
  uiMove: (v) => {
    tone(v, pickOf(v, [1200, 1260, 1150]) * v.p, { type: 'triangle', gain: 0.12, attack: 0.002, decay: 0.035 });
  },
  uiSelect: (v) => {
    tone(v, N.C6 * v.p, { type: 'triangle', gain: 0.12, decay: 0.06 });
    tone(v, N.F6 * v.p, { type: 'triangle', gain: 0.12, decay: 0.14, delay: 0.05 });
  },
  uiBack: (v) => {
    tone(v, N.F6 * v.p, { type: 'triangle', gain: 0.1, decay: 0.05 });
    tone(v, N.C6 * v.p, { type: 'triangle', gain: 0.1, decay: 0.1, delay: 0.05 });
  },
  typing: (v) => {
    noise(v, { type: 'highpass', freq: pickOf(v, [3200, 2600, 3800]) * v.p, q: 0.8, gain: 0.12, attack: 0.001, decay: 0.025 });
    noise(v, { type: 'bandpass', freq: pickOf(v, [420, 520, 380]) * v.p, q: 2, gain: 0.12, attack: 0.001, decay: 0.04, delay: 0.004 });
  },
  achievement: (v) => {
    [N.C6, N.F6].forEach((f, i) => bell(v, f * v.p, { gain: 0.15, decay: 0.7, ratio: 4, index: 0.5, delay: i * 0.12 }));
    for (let i = 0; i < 6; i++) tone(v, (N.C7 + v.rnd() * 1500) * v.p, { gain: 0.025, decay: 0.12, delay: 0.2 + i * 0.05 });
  },
  cheer: (v) => {
    // fallback when the rendered cheer is not loaded: a few bright "yay" glides and claps
    for (let k = 0; k < 5; k++) {
      const f = (360 + v.rnd() * 160) * v.p;
      tone(v, f, { type: 'sawtooth', lowpass: 2400, q: 1, gain: 0.04, attack: 0.05, hold: 0.25, decay: 0.2, glideTo: f * 1.25, glideTime: 0.3, vibHz: 6, vibCents: 30, delay: v.rnd() * 0.08 });
    }
    for (let i = 0; i < 8; i++) noise(v, { type: 'bandpass', freq: 1500 + v.rnd() * 800, q: 1.2, gain: 0.1, decay: 0.04, delay: 0.1 + i * 0.09 + v.rnd() * 0.03 });
  },
};
