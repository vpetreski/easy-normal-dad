// The long-running machine sounds, synthesized: each is a few oscillators and filtered noise whose frequencies
// all scale with `rate` and whose level follows `volume`, both with ramps.
import type { LoopId } from '../contracts';

export interface LoopVoice {
  setVolume(v: number, ramp: number, when: number): void;
  setRate(r: number, ramp: number, when: number): void;
  stop(fade: number, when: number): void;
}

interface Built {
  sources: AudioScheduledSourceNode[];
  scaled: { param: AudioParam; base: number }[];
}

function noiseSrc(ctx: BaseAudioContext, noise: AudioBuffer): AudioBufferSourceNode {
  const s = ctx.createBufferSource();
  s.buffer = noise;
  s.loop = true;
  return s;
}

function osc(ctx: BaseAudioContext, type: OscillatorType, f: number): OscillatorNode {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = f;
  return o;
}

function filt(ctx: BaseAudioContext, type: BiquadFilterType, f: number, q: number): BiquadFilterNode {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}

function gain(ctx: BaseAudioContext, g: number): GainNode {
  const n = ctx.createGain();
  n.gain.value = g;
  return n;
}

/** A tremolo: `lfo` Hz moving `target.gain` between base-depth and base+depth. */
function tremolo(ctx: BaseAudioContext, target: GainNode, hz: number, base: number, depth: number, b: Built): void {
  const lfo = osc(ctx, 'sine', hz);
  const d = gain(ctx, depth);
  target.gain.value = base;
  lfo.connect(d).connect(target.gain);
  b.sources.push(lfo);
  b.scaled.push({ param: lfo.frequency, base: hz });
}

const RECIPES: Record<LoopId, (ctx: BaseAudioContext, out: AudioNode, noise: AudioBuffer, b: Built) => void> = {
  washerRumble: (ctx, out, noise, b) => {
    const am = gain(ctx, 0.6);
    am.connect(out);
    tremolo(ctx, am, 1.6, 0.6, 0.35, b); // the drum's slow thump
    const n = noiseSrc(ctx, noise);
    const lp = filt(ctx, 'lowpass', 150, 0.9);
    n.connect(lp).connect(gain(ctx, 0.9)).connect(am);
    const hum = osc(ctx, 'sine', 48);
    hum.connect(gain(ctx, 0.28)).connect(am);
    const rattleAm = gain(ctx, 0.04);
    const rattle = noiseSrc(ctx, noise);
    rattle.connect(filt(ctx, 'bandpass', 950, 4)).connect(rattleAm).connect(out);
    tremolo(ctx, rattleAm, 11, 0.04, 0.035, b);
    b.sources.push(n, hum, rattle);
    b.scaled.push({ param: lp.frequency, base: 150 }, { param: hum.frequency, base: 48 });
  },
  dryerHum: (ctx, out, noise, b) => {
    const am = gain(ctx, 0.7);
    am.connect(out);
    tremolo(ctx, am, 0.75, 0.7, 0.2, b); // clothes tumbling
    const saw = osc(ctx, 'sawtooth', 100);
    const lp = filt(ctx, 'lowpass', 380, 0.7);
    saw.connect(lp).connect(gain(ctx, 0.1)).connect(am);
    const sub = osc(ctx, 'sine', 50);
    sub.connect(gain(ctx, 0.22)).connect(am);
    const air = noiseSrc(ctx, noise);
    const bp = filt(ctx, 'bandpass', 700, 0.7);
    air.connect(bp).connect(gain(ctx, 0.12)).connect(am);
    b.sources.push(saw, sub, air);
    b.scaled.push({ param: saw.frequency, base: 100 }, { param: sub.frequency, base: 50 }, { param: bp.frequency, base: 700 });
  },
  spinCycle: (ctx, out, noise, b) => {
    const am = gain(ctx, 0.7);
    am.connect(out);
    tremolo(ctx, am, 9, 0.7, 0.3, b);
    const saw = osc(ctx, 'sawtooth', 180);
    const vib = osc(ctx, 'sine', 7);
    const vd = gain(ctx, 40);
    vib.connect(vd).connect(saw.detune);
    const bp = filt(ctx, 'bandpass', 900, 2);
    saw.connect(bp).connect(gain(ctx, 0.14)).connect(am);
    const whoosh = noiseSrc(ctx, noise);
    const bp2 = filt(ctx, 'bandpass', 1400, 1.2);
    whoosh.connect(bp2).connect(gain(ctx, 0.2)).connect(am);
    const low = osc(ctx, 'sine', 62);
    low.connect(gain(ctx, 0.2)).connect(am);
    b.sources.push(saw, vib, whoosh, low);
    b.scaled.push(
      { param: saw.frequency, base: 180 }, { param: bp.frequency, base: 900 }, { param: bp2.frequency, base: 1400 },
      { param: low.frequency, base: 62 }, { param: vib.frequency, base: 7 },
    );
  },
};

export function startLoop(
  ctx: BaseAudioContext, dest: AudioNode, noise: AudioBuffer, id: LoopId, volume: number, rate: number, when: number,
  rnd: () => number,
): LoopVoice {
  const out = ctx.createGain();
  out.gain.value = 0;
  out.gain.setValueAtTime(0, when);
  out.gain.linearRampToValueAtTime(Math.max(0, volume), when + 0.25);
  out.connect(dest);
  const b: Built = { sources: [], scaled: [] };
  RECIPES[id](ctx, out, noise, b);
  for (const s of b.scaled) s.param.setValueAtTime(s.base * rate, when);
  for (const s of b.sources) {
    const buf = (s as Partial<AudioBufferSourceNode>).buffer;
    if (buf) (s as AudioBufferSourceNode).start(when, rnd() * Math.max(0, buf.duration - 0.1));
    else s.start(when);
  }
  let stopped = false;
  const ramp = (p: AudioParam, v: number, dur: number, t: number) => {
    p.cancelScheduledValues(t);
    p.setTargetAtTime(v, t, Math.max(0.005, dur / 3));
  };
  return {
    setVolume(v, dur, t) {
      if (!stopped) ramp(out.gain, Math.max(0, v), dur, t);
    },
    setRate(r, dur, t) {
      if (stopped) return;
      for (const s of b.scaled) ramp(s.param, s.base * Math.max(0.05, r), dur, t);
    },
    stop(fade, t) {
      if (stopped) return;
      stopped = true;
      ramp(out.gain, 0, Math.max(0.02, fade), t);
      for (const s of b.sources) s.stop(t + Math.max(0.02, fade) * 1.5 + 0.05);
    },
  };
}
