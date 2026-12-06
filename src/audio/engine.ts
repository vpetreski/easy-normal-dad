// The audio graph and everything that schedules sound on it. One Engine runs on a live AudioContext (times =
// ctx.currentTime) or on an OfflineAudioContext (times = the event log's), so the film render is the same mix.
//
//   music tracks ─► musicIn ─► tension low-pass ─► duck ─► musicVol ─┐
//   tension layer ──────────────────────────────► duck ──┘           ├─► master ─► compressor ─► limiter ─► out
//   sfx, screams, loops ───────────────────────────────► sfxVol ─────┘
import type { LoopId, MusicId, SfxId, Take } from '../contracts';
import { startLoop, type LoopVoice } from './loops';
import type { TrackInfo } from './music';
import { SFX, makeNoise, rng, type Voice } from './synth';

/** Base levels: music files are mastered at -16 LUFS; the bus keeps them under the SFX. */
export const MUSIC_BASE = 0.5;
export const SFX_BASE = 0.9;
export const VOICE_BASE = 0.8;
export const TENSION_FLOOR_HZ = 2500; // level music at tension 0: a little muffled, sneaky
export const TENSION_OPEN_HZ = 20000;

export interface SfxPlay {
  volume: number;
  pitch: number;
  pan: number;
  variant: number;
  jitter: number;
  seed: number;
}

/** Volume slider (0..1) to gain: a squared taper sounds even across the slider. */
export const taper = (v: number) => {
  const c = Math.min(1, Math.max(0, v));
  return c * c;
};

export function tensionCutoff(x: number): number {
  const c = Math.min(1, Math.max(0, x));
  return TENSION_FLOOR_HZ * Math.pow(TENSION_OPEN_HZ / TENSION_FLOOR_HZ, c);
}

export function tensionLayerGain(x: number): number {
  const c = Math.min(1, Math.max(0, (x - 0.3) / 0.7));
  return 0.16 * Math.pow(c, 1.5);
}

/** Move a param from wherever it is at `when` (cancelAndHold where the browser has it, our record otherwise). */
function holdAt(p: AudioParam, when: number, known: number): void {
  const anyP = p as AudioParam & { cancelAndHoldAtTime?: (t: number) => AudioParam };
  if (typeof anyP.cancelAndHoldAtTime === 'function') {
    anyP.cancelAndHoldAtTime(when);
  } else {
    p.cancelScheduledValues(when);
    p.setValueAtTime(known, when);
  }
}

interface Playing {
  id: MusicId;
  src: AudioBufferSourceNode;
  gain: GainNode;
  info: TrackInfo;
  ended: boolean;
  endsAt?: number;
}

export class Engine {
  readonly master: GainNode;
  readonly musicVol: GainNode;
  readonly sfxVol: GainNode;
  readonly musicIn: GainNode;
  readonly lowpass: BiquadFilterNode;
  readonly duckGain: GainNode;
  readonly tensionGain: GainNode;
  readonly noise: AudioBuffer;
  current: Playing | null = null;
  voices = new Map<string, AudioBuffer>();
  private tension = 0;
  private duckLevel = 1;

  constructor(readonly ctx: BaseAudioContext) {
    const c = ctx;
    this.noise = makeNoise(c, 2);
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -10;
    comp.knee.value = 8;
    comp.ratio.value = 2.5;
    comp.attack.value = 0.006;
    comp.release.value = 0.2;
    const lim = c.createDynamicsCompressor();
    lim.threshold.value = -1.5;
    lim.knee.value = 0;
    lim.ratio.value = 20;
    lim.attack.value = 0.002;
    lim.release.value = 0.08;
    this.master = c.createGain();
    this.master.connect(comp).connect(lim).connect(c.destination);
    this.musicVol = c.createGain();
    this.musicVol.gain.value = MUSIC_BASE;
    this.musicVol.connect(this.master);
    this.sfxVol = c.createGain();
    this.sfxVol.gain.value = SFX_BASE;
    this.sfxVol.connect(this.master);
    this.duckGain = c.createGain();
    this.duckGain.connect(this.musicVol);
    this.lowpass = c.createBiquadFilter();
    this.lowpass.type = 'lowpass';
    this.lowpass.Q.value = 0.5;
    this.lowpass.frequency.value = TENSION_OPEN_HZ;
    this.lowpass.connect(this.duckGain);
    this.musicIn = c.createGain();
    this.musicIn.connect(this.lowpass);
    this.tensionGain = c.createGain();
    this.tensionGain.gain.value = 0;
    this.tensionGain.connect(this.duckGain);
    this.buildTensionLayer();
  }

  /** A low D-A drone pulsing in eighth notes at 116 bpm and a thin high tremolo: in key with every track. */
  private buildTensionLayer(): void {
    const c = this.ctx;
    const pulse = c.createGain();
    pulse.gain.value = 0.5;
    const lfo = c.createOscillator();
    lfo.frequency.value = (116 / 60) * 2;
    const depth = c.createGain();
    depth.gain.value = 0.5;
    lfo.connect(depth).connect(pulse.gain);
    const lp = c.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 520;
    lp.Q.value = 1.2;
    lp.connect(pulse).connect(this.tensionGain);
    const oscs: OscillatorNode[] = [lfo];
    for (const [f, det] of [[73.42, -6], [73.42, 6], [110, 0]] as const) {
      const o = c.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = f;
      o.detune.value = det;
      const g = c.createGain();
      g.gain.value = 0.22;
      o.connect(g).connect(lp);
      oscs.push(o);
    }
    const shimmer = c.createGain();
    shimmer.gain.value = 0.03;
    const trem = c.createOscillator();
    trem.frequency.value = 9;
    const td = c.createGain();
    td.gain.value = 0.025;
    trem.connect(td).connect(shimmer.gain);
    for (const f of [1174.66, 1318.51]) {
      const o = c.createOscillator();
      o.frequency.value = f;
      o.connect(shimmer);
      oscs.push(o);
    }
    shimmer.connect(this.tensionGain);
    oscs.push(trem);
    for (const o of oscs) o.start(0);
  }

  setVolumes(v: { master: number; music: number; sfx: number }, when: number): void {
    this.master.gain.setTargetAtTime(taper(v.master), when, 0.03);
    this.musicVol.gain.setTargetAtTime(MUSIC_BASE * taper(v.music), when, 0.03);
    this.sfxVol.gain.setTargetAtTime(SFX_BASE * taper(v.sfx), when, 0.03);
  }

  /** True when `id` is already playing (or still sounding: a one-shot that has not ended). */
  isPlaying(id: MusicId, t?: number): boolean {
    if (t !== undefined) this.refreshEnded(t);
    return !!this.current && this.current.id === id && !this.current.ended;
  }

  playMusic(id: MusicId, buffer: AudioBuffer, info: TrackInfo, fade: number, when: number): void {
    if (this.isPlaying(id)) return;
    const f = Math.max(0.01, fade);
    this.fadeOutCurrent(f, when);
    const c = this.ctx;
    const src = c.createBufferSource();
    src.buffer = buffer;
    let offset = 0;
    if (info.loop && info.loopStart !== undefined && info.loopEnd !== undefined) {
      src.loop = true;
      src.loopStart = info.loopStart;
      src.loopEnd = Math.min(info.loopEnd, buffer.duration);
      offset = info.loopStart;
    }
    const g = c.createGain();
    g.gain.value = 0;
    g.gain.setValueAtTime(0, when);
    g.gain.linearRampToValueAtTime(1, when + f);
    src.connect(g).connect(this.musicIn);
    src.start(when, offset);
    const playing: Playing = { id, src, gain: g, info, ended: false };
    src.onended = () => {
      playing.ended = true;
    };
    if (!info.loop) {
      // one-shots: mark ended on the schedule too (an OfflineAudioContext fires onended late or not at all)
      playing.endsAt = when + buffer.duration - offset;
    }
    this.current = playing;
    this.applyTension(when);
  }

  /** For one-shots: whether it has finished by `t` (the scheduled end, so offline replays agree with live). */
  refreshEnded(t: number): void {
    const p = this.current;
    if (p && p.endsAt !== undefined && t >= p.endsAt) p.ended = true;
  }

  private fadeOutCurrent(fade: number, when: number): void {
    const old = this.current;
    if (!old) return;
    holdAt(old.gain.gain, when, old.ended ? 0 : 1);
    old.gain.gain.linearRampToValueAtTime(0, when + fade);
    try {
      old.src.stop(when + fade + 0.05);
    } catch {
      // already stopped
    }
    this.current = null;
  }

  stopMusic(fade: number, when: number): void {
    this.fadeOutCurrent(Math.max(0.01, fade), when);
  }

  setTension(x: number, when: number): void {
    this.tension = Math.min(1, Math.max(0, x));
    this.applyTension(when);
  }

  private applyTension(when: number): void {
    const level = !!this.current?.info.level;
    const x = level ? this.tension : 1;
    this.lowpass.frequency.setTargetAtTime(tensionCutoff(x), when, 0.12);
    this.tensionGain.gain.setTargetAtTime(level ? tensionLayerGain(this.tension) : 0, when, 0.25);
  }

  duck(amount: number, seconds: number, when: number): void {
    const low = 1 - Math.min(1, Math.max(0, amount));
    const p = this.duckGain.gain;
    holdAt(p, when, this.duckLevel);
    p.linearRampToValueAtTime(low, when + 0.05);
    p.setValueAtTime(low, when + 0.05 + Math.max(0, seconds));
    p.linearRampToValueAtTime(1, when + 0.05 + Math.max(0, seconds) + 0.4);
    this.duckLevel = 1;
  }

  private voiceOut(volume: number, pan: number): GainNode {
    const c = this.ctx;
    const out = c.createGain();
    out.gain.value = Math.max(0, volume);
    if (pan && typeof c.createStereoPanner === 'function') {
      const p = c.createStereoPanner();
      p.pan.value = Math.min(1, Math.max(-1, pan));
      out.connect(p).connect(this.sfxVol);
    } else {
      out.connect(this.sfxVol);
    }
    return out;
  }

  sfx(id: SfxId, o: SfxPlay, when: number): void {
    const out = this.voiceOut(o.volume, o.pan);
    const cheer = id === 'cheer' ? this.voices.get('cheer') : undefined;
    if (cheer) {
      this.playBuffer(cheer, out, when, o.jitter * o.pitch, VOICE_BASE);
      return;
    }
    const v: Voice = { ctx: this.ctx, out, t: when, p: o.pitch * o.jitter, v: o.variant, rnd: rng(o.seed), noise: this.noise };
    SFX[id](v);
  }

  private playBuffer(buf: AudioBuffer, out: AudioNode, when: number, rate: number, level: number): void {
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = this.ctx.createGain();
    g.gain.value = level;
    src.connect(g).connect(out);
    src.start(when);
  }

  scream(take: Take, when: number): void {
    const out = this.voiceOut(1, 0);
    const buf = this.voices.get(`scream-${take}`);
    if (buf) {
      this.playBuffer(buf, out, when, 1, VOICE_BASE);
      return;
    }
    // not loaded yet: a synthesized squeal so a catch is never silent
    const v: Voice = { ctx: this.ctx, out, t: when, p: 1, v: 0, rnd: rng(take), noise: this.noise };
    const f0 = 900 + take * 80;
    const o = v.ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(f0, when);
    o.frequency.exponentialRampToValueAtTime(f0 * 1.5, when + 0.6);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.8, when + 1.0);
    const lp = v.ctx.createBiquadFilter();
    lp.type = 'bandpass';
    lp.frequency.value = 1400;
    lp.Q.value = 1.5;
    const g = v.ctx.createGain();
    g.gain.value = 0;
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(0.3, when + 0.04);
    g.gain.setTargetAtTime(0.0001, when + 0.8, 0.08);
    o.connect(lp).connect(g).connect(out);
    o.start(when);
    o.stop(when + 1.2);
  }

  loop(id: LoopId, volume: number, rate: number, when: number, seed: number): LoopVoice {
    return startLoop(this.ctx, this.sfxVol, this.noise, id, volume, rate, when, rng(seed));
  }
}
