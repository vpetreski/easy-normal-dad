import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { MusicId, SfxId, LoopId } from '../../src/contracts';
import { audioBufferToWav, createAudio, MUSIC_MANIFEST, preloadMusic, setAudioClock } from '../../src/audio';
import { Engine, tensionCutoff, tensionLayerGain, taper } from '../../src/audio/engine';
import { MUSIC_IDS, VOICE_FILES } from '../../src/audio/music';
import { replay } from '../../src/audio/offline';
import { SFX } from '../../src/audio/synth';

const PUBLIC = resolve(__dirname, '../../public');
const ALL_MUSIC: MusicId[] = ['title', 'laundry', 'house', 'office', 'dad', 'boss', 'victory', 'credits'];
const ALL_SFX: SfxId[] = [
  'step', 'dash', 'bump', 'coin', 'button', 'brick', 'pick', 'massage', 'snore', 'machineAlert', 'machineCharge',
  'machineSpin', 'machineThud', 'machineLose', 'dryerWake', 'hide', 'unhide', 'sniff', 'slip', 'clapper', 'prompt',
  'promptYes', 'promptNo', 'pizza', 'door', 'reunion', 'levelClear', 'gameOver', 'uiMove', 'uiSelect', 'uiBack',
  'typing', 'achievement', 'cheer',
];

describe('music manifest', () => {
  it('lists every MusicId with existing files', () => {
    expect([...MUSIC_IDS].sort()).toEqual([...ALL_MUSIC].sort());
    for (const id of ALL_MUSIC) {
      const t = MUSIC_MANIFEST.tracks[id];
      expect(t, id).toBeDefined();
      for (const fmt of ['m4a', 'webm'] as const) {
        const file = resolve(PUBLIC, t.files[fmt]);
        expect(existsSync(file), file).toBe(true);
        expect(statSync(file).size).toBe(t.bytes[fmt]);
      }
    }
  });

  it('keeps loop points inside each track and one-shots where they belong', () => {
    for (const id of ALL_MUSIC) {
      const t = MUSIC_MANIFEST.tracks[id];
      expect(t.duration).toBeGreaterThan(5);
      if (t.loop) {
        expect(t.loopStart, id).toBeGreaterThanOrEqual(0);
        expect(t.loopEnd!, id).toBeGreaterThan(t.loopStart! + 10);
        expect(t.loopEnd!, id).toBeLessThanOrEqual(t.duration);
        // cyclic padding on both sides absorbs codec priming
        expect(t.loopStart!, id).toBeGreaterThanOrEqual(0.25);
        expect(t.duration - t.loopEnd!, id).toBeGreaterThanOrEqual(0.25);
      }
    }
    expect(MUSIC_MANIFEST.tracks.victory.loop).toBe(false);
    expect(MUSIC_MANIFEST.tracks.victory.duration).toBeGreaterThanOrEqual(8);
    expect(MUSIC_MANIFEST.tracks.victory.duration).toBeLessThanOrEqual(12.5);
    const credits = MUSIC_MANIFEST.tracks.credits;
    expect(credits.duration).toBeGreaterThanOrEqual(60);
    expect(credits.duration).toBeLessThanOrEqual(90);
    for (const id of ['laundry', 'house', 'office', 'dad', 'boss'] as MusicId[]) expect(MUSIC_MANIFEST.tracks[id].level).toBe(true);
    for (const id of ['title', 'victory', 'credits'] as MusicId[]) expect(MUSIC_MANIFEST.tracks[id].level).toBe(false);
  });

  it('fits the 10 MB music budget (both formats together)', () => {
    let total = 0;
    for (const id of ALL_MUSIC) total += MUSIC_MANIFEST.tracks[id].bytes.m4a + MUSIC_MANIFEST.tracks[id].bytes.webm;
    expect(total).toBeLessThanOrEqual(10 * 1024 * 1024);
  });

  it('has the screams and the cheer on disk', () => {
    for (const id of VOICE_FILES) {
      for (const fmt of ['m4a', 'webm']) expect(existsSync(resolve(PUBLIC, `audio/voice/${id}.${fmt}`)), id).toBe(true);
    }
  });

  it('has a synth recipe for every SfxId', () => {
    expect(Object.keys(SFX).sort()).toEqual([...ALL_SFX].sort());
  });
});

describe('createAudio without Web Audio (Node)', () => {
  it('never throws and stays silent', async () => {
    const audio = createAudio();
    expect(audio.unlocked).toBe(false);
    expect(() => {
      audio.playMusic('title');
      audio.setTension(0.5);
      audio.duck(0.5, 1);
      for (const id of ALL_SFX) audio.sfx(id, { volume: 0.5, pitch: 1.2, pan: -0.3 });
      const h = audio.loop('washerRumble', { volume: 0.4 });
      h.setVolume(0.2, 0.5);
      h.setRate(1.5, 0.5);
      h.stop(0.2);
      for (const take of [1, 2, 3, 4] as const) audio.scream(take);
      audio.setVolumes({ master: 0.5, music: 0.2, sfx: 1 });
      audio.suspend();
      audio.resume();
      audio.stopMusic();
      preloadMusic(audio, 'laundry');
    }).not.toThrow();
    await expect(audio.unlock()).resolves.toBeUndefined();
    expect(audio.unlocked).toBe(true);
    await audio.unlock(); // idempotent
  });
});

describe('event log', () => {
  it('records every call on the clock it is given', () => {
    const audio = createAudio();
    let t = 10;
    setAudioClock(audio, () => t);
    audio.playMusic('laundry', 2);
    t = 10.5;
    audio.sfx('coin', { pitch: 1.1 });
    t = 11;
    audio.scream(3);
    audio.duck(0.6, 1.5);
    audio.setTension(0.42);
    const h = audio.loop('spinCycle', { volume: 0.3, rate: 1.2 });
    t = 12;
    h.setRate(2, 0.4);
    h.setVolume(0.8);
    h.stop(0.5);
    audio.stopMusic(1);
    const ev = audio.events;
    expect(ev.map((e) => e.kind)).toEqual(['music', 'sfx', 'scream', 'duck', 'tension', 'loop', 'loop', 'loop', 'loopStop', 'musicStop']);
    expect(ev[0]).toMatchObject({ t: 10, id: 'laundry', opts: { fade: 2 } });
    expect(ev[1]).toMatchObject({ t: 10.5, id: 'coin' });
    expect(ev[1]!.opts!.pitch).toBe(1.1);
    expect(ev[1]!.opts!.variant).toBeGreaterThanOrEqual(0);
    expect(ev[1]!.opts!.variant).toBeLessThan(3);
    expect(Math.abs(Math.log2(ev[1]!.opts!.jitter!) * 12)).toBeLessThanOrEqual(0.81);
    expect(ev[2]).toMatchObject({ id: 'take3', opts: { take: 3 } });
    expect(ev[3]!.opts).toEqual({ amount: 0.6, seconds: 1.5 });
    expect(ev[4]!.opts).toEqual({ x: 0.42 });
    const handle = ev[5]!.opts!.handle;
    expect(ev[5]).toMatchObject({ id: 'spinCycle', opts: { volume: 0.3, rate: 1.2 } });
    expect(ev[6]).toMatchObject({ t: 12, opts: { handle, update: 1, rate: 2, ramp: 0.4 } });
    expect(ev[7]!.opts).toMatchObject({ handle, update: 1, volume: 0.8 });
    expect(ev[8]).toMatchObject({ kind: 'loopStop', opts: { handle, fade: 0.5 } });
    expect(ev[9]).toMatchObject({ kind: 'musicStop', id: 'laundry' });
  });

  it('keeps the sniff on its pitch and drops stacked double triggers', () => {
    const audio = createAudio();
    let t = 0;
    setAudioClock(audio, () => t);
    audio.sfx('sniff', { pitch: 1.7 });
    audio.sfx('sniff', { pitch: 1.7 }); // same instant: dropped
    t = 0.1;
    audio.sfx('sniff', { pitch: 0.6 });
    const sniffs = audio.events.filter((e) => e.id === 'sniff');
    expect(sniffs).toHaveLength(2);
    expect(sniffs[0]!.opts!.jitter).toBe(1);
    expect(sniffs[1]!.opts!.pitch).toBe(0.6);
  });

  it('logs tension changes, not every identical frame', () => {
    const audio = createAudio();
    for (let i = 0; i < 60; i++) audio.setTension(0.5);
    audio.setTension(0.505);
    audio.setTension(0.6);
    audio.setTension(0);
    expect(audio.events.filter((e) => e.kind === 'tension').map((e) => e.opts!.x)).toEqual([0.5, 0.6, 0]);
  });
});

// ───────────────────────── a recording fake of the Web Audio graph, for the mixer bookkeeping

class FakeParam {
  calls: [string, ...number[]][] = [];
  constructor(public value = 0) {}
  setValueAtTime(v: number, t: number) { this.calls.push(['set', v, t]); this.value = v; return this; }
  linearRampToValueAtTime(v: number, t: number) { this.calls.push(['lin', v, t]); this.value = v; return this; }
  exponentialRampToValueAtTime(v: number, t: number) { this.calls.push(['exp', v, t]); this.value = v; return this; }
  setTargetAtTime(v: number, t: number, c: number) { this.calls.push(['target', v, t, c]); this.value = v; return this; }
  cancelScheduledValues(t: number) { this.calls.push(['cancel', t]); return this; }
  cancelAndHoldAtTime(t: number) { this.calls.push(['hold', t]); return this; }
}

class FakeNode {
  outputs: unknown[] = [];
  connect<T>(n: T): T { this.outputs.push(n); return n; }
  disconnect() {}
}

class FakeSource extends FakeNode {
  buffer: { duration: number } | null = null;
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  playbackRate = new FakeParam(1);
  frequency = new FakeParam(440);
  detune = new FakeParam(0);
  type = 'sine';
  started: number[][] = [];
  stopped: number[] = [];
  onended: (() => void) | null = null;
  start(...a: number[]) { this.started.push(a); }
  stop(t = 0) { this.stopped.push(t); }
}

function fakeCtx() {
  const made: { sources: FakeSource[] } = { sources: [] };
  const ctx = {
    sampleRate: 48000,
    currentTime: 0,
    destination: new FakeNode(),
    createGain: () => Object.assign(new FakeNode(), { gain: new FakeParam(1) }),
    createBiquadFilter: () => Object.assign(new FakeNode(), { type: 'lowpass', frequency: new FakeParam(350), Q: new FakeParam(1), gain: new FakeParam(0) }),
    createDynamicsCompressor: () => Object.assign(new FakeNode(), {
      threshold: new FakeParam(), knee: new FakeParam(), ratio: new FakeParam(), attack: new FakeParam(), release: new FakeParam(),
    }),
    createStereoPanner: () => Object.assign(new FakeNode(), { pan: new FakeParam(0) }),
    createOscillator: () => { const s = new FakeSource(); made.sources.push(s); return s; },
    createBufferSource: () => { const s = new FakeSource(); made.sources.push(s); return s; },
    createBuffer: (ch: number, len: number, sr: number) => ({
      numberOfChannels: ch, length: len, sampleRate: sr, duration: len / sr, getChannelData: () => new Float32Array(len),
    }),
  };
  return { ctx: ctx as unknown as BaseAudioContext, made };
}

const buf = (seconds: number) => ({ duration: seconds }) as AudioBuffer;

describe('mixer bookkeeping (fake graph)', () => {
  it('crossfades between tracks, ignores the same id, replays an ended one-shot', () => {
    const { ctx } = fakeCtx();
    const e = new Engine(ctx);
    const title = MUSIC_MANIFEST.tracks.title;
    e.playMusic('title', buf(title.duration), title, 1, 0);
    const first = e.current!;
    const src1 = first.src as unknown as FakeSource;
    expect(src1.loop).toBe(true);
    expect(src1.loopStart).toBe(title.loopStart);
    expect(src1.loopEnd).toBe(title.loopEnd);
    expect(src1.started[0]).toEqual([0, title.loopStart]);
    e.playMusic('title', buf(title.duration), title, 1, 2); // same id: no-op
    expect(e.current).toBe(first);
    const laundry = MUSIC_MANIFEST.tracks.laundry;
    e.playMusic('laundry', buf(laundry.duration), laundry, 2, 5);
    const g1 = first.gain.gain as unknown as FakeParam;
    expect(g1.calls).toContainEqual(['hold', 5]);
    expect(g1.calls).toContainEqual(['lin', 0, 7]);
    expect(src1.stopped[0]).toBeCloseTo(7.05);
    const g2 = e.current!.gain.gain as unknown as FakeParam;
    expect(g2.calls).toEqual([['set', 0, 5], ['lin', 1, 7]]);
    expect(g2.value).toBe(1);
    expect(e.current!.id).toBe('laundry');

    const victory = MUSIC_MANIFEST.tracks.victory;
    e.playMusic('victory', buf(victory.duration), victory, 0.5, 10);
    expect((e.current!.src as unknown as FakeSource).loop).toBe(false);
    expect(e.isPlaying('victory', 10 + victory.duration - 0.1)).toBe(true);
    expect(e.isPlaying('victory', 10 + victory.duration + 0.1)).toBe(false);
    const before = e.current;
    e.playMusic('victory', buf(victory.duration), victory, 0.5, 30);
    expect(e.current).not.toBe(before);
    e.stopMusic(1, 40);
    expect(e.current).toBeNull();
  });

  it('opens the low-pass with tension only on level music', () => {
    const { ctx } = fakeCtx();
    const e = new Engine(ctx);
    const lp = e.lowpass.frequency as unknown as FakeParam;
    e.playMusic('laundry', buf(70), MUSIC_MANIFEST.tracks.laundry, 1, 0);
    e.setTension(0, 1);
    expect(lp.value).toBeCloseTo(tensionCutoff(0));
    e.setTension(1, 2);
    expect(lp.value).toBeCloseTo(20000);
    e.setTension(0, 3);
    e.playMusic('credits', buf(80), MUSIC_MANIFEST.tracks.credits, 1, 4);
    expect(lp.value).toBeCloseTo(20000);
    expect(tensionCutoff(0.5)).toBeGreaterThan(tensionCutoff(0.2));
    expect(tensionLayerGain(0.2)).toBe(0);
    expect(tensionLayerGain(1)).toBeGreaterThan(tensionLayerGain(0.6));
    expect(taper(0.5)).toBeCloseTo(0.25);
  });

  it('ducks and recovers', () => {
    const { ctx } = fakeCtx();
    const e = new Engine(ctx);
    e.duck(0.7, 2, 1);
    const p = e.duckGain.gain as unknown as FakeParam;
    expect(p.calls).toEqual([['hold', 1], ['lin', expect.closeTo(0.3, 5), 1.05], ['set', expect.closeTo(0.3, 5), 3.05], ['lin', 1, expect.closeTo(3.45, 5)]]);
  });

  it('replays a log: music once, sfx with the logged variant, loops with their updates', () => {
    const { ctx, made } = fakeCtx();
    const e = new Engine(ctx);
    const calls: string[] = [];
    const orig = { sfx: e.sfx.bind(e), loop: e.loop.bind(e) };
    e.sfx = (id, o, t) => { calls.push(`sfx:${id}:${o.variant}:${o.seed}@${t}`); orig.sfx(id, o, t); };
    e.loop = (id: LoopId, v, r, t, s) => { calls.push(`loop:${id}:${v}:${r}@${t}`); return orig.loop(id, v, r, t, s); };
    const buffers = new Map<MusicId, AudioBuffer>([['house', buf(70)]]);
    replay(e, [
      { t: 0, kind: 'music', id: 'house', opts: { fade: 1 } },
      { t: 1, kind: 'music', id: 'house', opts: { fade: 1 } },
      { t: 2, kind: 'sfx', id: 'coin', opts: { volume: 1, pitch: 1, pan: 0, variant: 2, jitter: 1, seed: 9 } },
      { t: 3, kind: 'loop', id: 'washerRumble', opts: { handle: 1, volume: 0.5, rate: 1, seed: 4 } },
      { t: 4, kind: 'loop', id: 'washerRumble', opts: { handle: 1, update: 1, rate: 2, ramp: 0.5 } },
      { t: 5, kind: 'loopStop', id: 'washerRumble', opts: { handle: 1, fade: 0.5 } },
      { t: 99, kind: 'sfx', id: 'coin' },
    ], 60, buffers);
    expect(calls).toEqual(['sfx:coin:2:9@2', 'loop:washerRumble:0.5:1@3']);
    expect(e.current?.id).toBe('house');
    const musicSources = made.sources.filter((s) => s.buffer && s.buffer.duration === 70);
    expect(musicSources).toHaveLength(1);
    expect(made.sources.some((s) => s.stopped.some((t) => t > 5 && t < 6.5))).toBe(true);
  });

  it('builds every SFX recipe without errors', () => {
    const { ctx } = fakeCtx();
    const e = new Engine(ctx);
    for (const id of ALL_SFX) e.sfx(id, { volume: 1, pitch: 1, pan: 0.2, variant: 1, jitter: 1, seed: 3 }, 0);
    for (const take of [1, 2, 3, 4] as const) e.scream(take, 0);
    for (const id of ['washerRumble', 'dryerHum', 'spinCycle'] as LoopId[]) {
      const v = e.loop(id, 0.5, 1, 0, 1);
      v.setRate(1.5, 0.2, 1);
      v.setVolume(0.1, 0.2, 1);
      v.stop(0.3, 2);
    }
  });
});

describe('audioBufferToWav', () => {
  it('writes a 48 kHz 16-bit stereo WAV', () => {
    const len = 4800;
    const l = new Float32Array(len).fill(0.5), r = new Float32Array(len).fill(-1);
    const wav = audioBufferToWav({ numberOfChannels: 2, sampleRate: 48000, length: len, getChannelData: (c) => (c ? r : l) });
    const v = new DataView(wav);
    const tag = (o: number) => String.fromCharCode(...new Uint8Array(wav, o, 4));
    expect(tag(0)).toBe('RIFF');
    expect(tag(8)).toBe('WAVE');
    expect(v.getUint16(22, true)).toBe(2);
    expect(v.getUint32(24, true)).toBe(48000);
    expect(v.getUint16(34, true)).toBe(16);
    expect(v.getUint32(40, true)).toBe(len * 4);
    expect(v.getInt16(44, true)).toBe(Math.round(0.5 * 32767));
    expect(v.getInt16(46, true)).toBe(-32768);
  });

  it('resamples 44.1 kHz to 48 kHz', () => {
    const len = 44100;
    const d = new Float32Array(len);
    const wav = audioBufferToWav({ numberOfChannels: 1, sampleRate: 44100, length: len, getChannelData: () => d });
    expect(new DataView(wav).getUint32(40, true)).toBe(48000 * 2);
  });
});

describe('unlock inside the gesture (iOS)', () => {
  it('creates the context, resumes it and plays a silent sample synchronously, and asks again on every call', async () => {
    const { ctx, made } = fakeCtx();
    const c = ctx as unknown as { state: string; resume: () => Promise<void> };
    let resumes = 0;
    const pending: (() => void)[] = [];
    c.state = 'suspended';
    // the first resume (say, from a non-gesture) never settles; the second is the gesture that works
    c.resume = () => {
      resumes++;
      return new Promise<void>((res) => pending.push(res));
    };
    const g = globalThis as unknown as { AudioContext?: unknown };
    const prev = g.AudioContext;
    g.AudioContext = function FakeAudioContext() { return ctx; };
    try {
      const audio = createAudio();
      const p1 = audio.unlock();
      // synchronous: resume() asked and the one-sample buffer started before any await
      expect(resumes).toBe(1);
      const silent = made.sources.filter((s) => s.started.length > 0);
      expect(silent.length).toBeGreaterThanOrEqual(1);
      const p2 = audio.unlock();
      expect(resumes).toBe(2);
      expect(audio.unlocked).toBe(false);
      c.state = 'running';
      pending[1]!();
      await p2;
      expect(audio.unlocked).toBe(true);
      void p1;
      // once running, no more resume() calls
      await audio.unlock();
      expect(resumes).toBe(2);
    } finally {
      g.AudioContext = prev;
    }
  });
});
