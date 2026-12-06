// The audio module: music (ACE-Step 1.5 tracks, lazy-loaded, gapless loops), runtime-synthesized SFX and machine
// loops, the four pre-rendered screams, a mixer with tension and ducking, and an event log the film renderer
// replays offline (renderOffline). Without an AudioContext (Node, Vitest) everything is a silent no-op.
import type { AudioApi, AudioEvent, LoopHandle, LoopId, MusicId, SfxId, Take } from '../contracts';
import { Engine } from './engine';
import type { LoopVoice } from './loops';
import { Loader, MANIFEST, NEXT_TRACK, VOICE_FILES } from './music';

export { renderOffline } from './offline';
export { audioBufferToWav } from './wav';
export { MANIFEST as MUSIC_MANIFEST } from './music';

/** Pitch jitter per SFX, in semitones (±). The sniff carries closeness in its pitch, so it gets none. */
const JITTER: Partial<Record<SfxId, number>> = { sniff: 0, uiMove: 0.3, uiSelect: 0, uiBack: 0, typing: 1.2, step: 1.5 };
const DEFAULT_JITTER = 0.8;
const MAX_EVENTS = 100_000;

interface Internal {
  setClock(fn: () => number): void;
  preload(id: MusicId): void;
}

const internals = new WeakMap<AudioApi, Internal>();

/** Event times come from `fn` (seconds) instead of the wall clock: the film renderer passes simulation time. */
export function setAudioClock(audio: AudioApi, fn: () => number): void {
  internals.get(audio)?.setClock(fn);
}

/** Start downloading a track now (e.g. the next level's) so it starts without a gap when asked for. */
export function preloadMusic(audio: AudioApi, id: MusicId): void {
  internals.get(audio)?.preload(id);
}

type Ctor = new (opts?: AudioContextOptions) => AudioContext;

export function createAudio(): AudioApi {
  const events: AudioEvent[] = [];
  const perf = (): number => (globalThis.performance ? globalThis.performance.now() : Date.now()) / 1000;
  const start = perf();
  let clock = (): number => perf() - start;
  let ctx: AudioContext | null = null;
  let engine: Engine | null = null;
  let unlocked = false;
  let wanted: MusicId | null = null;
  let wantedFade = 1.2;
  let tension = 0;
  let loggedTension = -1;
  let handleSeq = 0;
  const vol = { master: 1, music: 1, sfx: 1 };
  const lastSfx = new Map<SfxId, number>();
  const music = new Loader(3);
  const voices = new Loader(8);

  const now = (): number => (ctx ? ctx.currentTime : 0);
  const log = (kind: AudioEvent['kind'], id: string, opts?: Record<string, number>): number => {
    const t = Math.round(clock() * 1000) / 1000;
    events.push(opts ? { t, kind, id, opts } : { t, kind, id });
    if (events.length > MAX_EVENTS) events.splice(0, MAX_EVENTS / 10);
    return t;
  };

  const prefetch = (id: MusicId | undefined) => {
    if (!id) return;
    music.prefetch(`music:${id}`).catch(() => {});
  };

  const startWanted = () => {
    const id = wanted;
    if (!id || !engine || !ctx) return;
    const info = MANIFEST.tracks[id];
    const begin = (buf: AudioBuffer) => {
      if (wanted !== id || !engine || !ctx || engine.isPlaying(id, ctx.currentTime)) return;
      engine.playMusic(id, buf, info, wantedFade, ctx.currentTime);
      prefetch(NEXT_TRACK[id]);
    };
    const have = music.get(`music:${id}`);
    if (have) begin(have);
    else music.load(ctx, `music:${id}`).then(begin, () => {});
  };

  const loadVoices = () => {
    if (!ctx || !engine) return;
    for (const id of VOICE_FILES) {
      voices.load(ctx, `voice:${id}`).then((b) => engine?.voices.set(id, b), () => {});
    }
  };

  const ensureContext = (): AudioContext | null => {
    if (ctx) return ctx;
    const g = globalThis as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
    const AC = g.AudioContext ?? g.webkitAudioContext;
    if (!AC) return null;
    try {
      ctx = new AC({ latencyHint: 'interactive' });
    } catch {
      try {
        ctx = new AC();
      } catch {
        return null;
      }
    }
    engine = new Engine(ctx);
    engine.setVolumes(vol, 0);
    engine.setTension(tension, 0);
    loadVoices();
    return ctx;
  };

  const api: AudioApi = {
    unlock(): Promise<void> {
      // Everything that needs the user gesture runs synchronously, before any await: create the context, resume()
      // it and start a one-sample silent buffer. iOS Safari only unlocks output inside the gesture handler, so every
      // call (the app calls this on each gesture until `unlocked`) asks again; an earlier resume() made outside a
      // gesture (from the frame loop) may never settle and must not stop this one.
      const c = ensureContext();
      if (!c) {
        unlocked = true; // no Web Audio here: stay silent, never throw
        return Promise.resolve();
      }
      let resumed: Promise<void> | undefined;
      if (c.state !== 'running') {
        try {
          resumed = c.resume();
        } catch {
          resumed = undefined;
        }
      }
      try {
        const b = c.createBuffer(1, 1, 22050);
        const s = c.createBufferSource();
        s.buffer = b;
        s.connect(c.destination);
        s.start(0);
      } catch {
        // ignore
      }
      const settle = () => {
        if (c.state === 'running' && !unlocked) {
          unlocked = true;
          startWanted();
        }
      };
      if (c.state === 'running') {
        settle();
        return Promise.resolve();
      }
      return Promise.resolve(resumed).catch(() => {}).then(settle);
    },
    get unlocked() {
      return unlocked;
    },
    playMusic(id: MusicId, fadeSeconds = 1.2) {
      log('music', id, { fade: fadeSeconds });
      if (!(id in MANIFEST.tracks)) return;
      if (wanted === id && (!engine || !ctx || engine.isPlaying(id, ctx.currentTime))) return;
      if (wanted === id && engine && ctx) {
        // still loading: the load's own callback starts it
        if (!music.get(`music:${id}`)) return;
      }
      wanted = id;
      wantedFade = fadeSeconds;
      if (unlocked) startWanted();
    },
    stopMusic(fadeSeconds = 1.0) {
      log('musicStop', wanted ?? '', { fade: fadeSeconds });
      wanted = null;
      engine?.stopMusic(fadeSeconds, now());
    },
    setTension(x: number) {
      const c = Math.min(1, Math.max(0, Number.isFinite(x) ? x : 0));
      tension = c;
      if (Math.abs(c - loggedTension) >= 0.01 || ((c === 0 || c === 1) && c !== loggedTension)) {
        loggedTension = c;
        log('tension', 'tension', { x: Math.round(c * 1000) / 1000 });
      }
      engine?.setTension(c, now());
    },
    duck(amount: number, seconds: number) {
      log('duck', 'duck', { amount, seconds });
      engine?.duck(amount, seconds, now());
    },
    sfx(id: SfxId, opts?: { volume?: number; pitch?: number; pan?: number }) {
      const t = clock();
      const last = lastSfx.get(id);
      if (last !== undefined && t >= last && t - last < 0.03) return; // stacked double triggers
      lastSfx.set(id, t);
      const semis = JITTER[id] ?? DEFAULT_JITTER;
      const play = {
        volume: opts?.volume ?? 1,
        pitch: opts?.pitch ?? 1,
        pan: opts?.pan ?? 0,
        variant: Math.floor(Math.random() * 3),
        jitter: Math.round(Math.pow(2, ((Math.random() * 2 - 1) * semis) / 12) * 10000) / 10000,
        seed: Math.floor(Math.random() * 2 ** 31),
      };
      log('sfx', id, play);
      if (unlocked) engine?.sfx(id, play, now());
    },
    loop(id: LoopId, opts?: { volume?: number; rate?: number }): LoopHandle {
      const handle = ++handleSeq;
      const volume = opts?.volume ?? 1;
      const rate = opts?.rate ?? 1;
      const seed = Math.floor(Math.random() * 2 ** 31);
      log('loop', id, { handle, volume, rate, seed });
      let voice: LoopVoice | null = unlocked && engine ? engine.loop(id, volume, rate, now(), seed) : null;
      return {
        setVolume(v: number, rampSeconds = 0.15) {
          log('loop', id, { handle, update: 1, volume: v, ramp: rampSeconds });
          voice?.setVolume(v, rampSeconds, now());
        },
        setRate(r: number, rampSeconds = 0.15) {
          log('loop', id, { handle, update: 1, rate: r, ramp: rampSeconds });
          voice?.setRate(r, rampSeconds, now());
        },
        stop(fadeSeconds = 0.3) {
          log('loopStop', id, { handle, fade: fadeSeconds });
          voice?.stop(fadeSeconds, now());
          voice = null;
        },
      };
    },
    scream(take: Take) {
      log('scream', `take${take}`, { take });
      if (unlocked) engine?.scream(take, now());
    },
    setVolumes(v: { master?: number; music?: number; sfx?: number }) {
      if (v.master !== undefined) vol.master = v.master;
      if (v.music !== undefined) vol.music = v.music;
      if (v.sfx !== undefined) vol.sfx = v.sfx;
      engine?.setVolumes(vol, now());
    },
    suspend() {
      if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
    },
    resume() {
      if (ctx && unlocked && ctx.state !== 'running') ctx.resume().catch(() => {});
    },
    events,
  };

  internals.set(api, {
    setClock(fn) {
      clock = fn;
    },
    preload(id) {
      if (id in MANIFEST.tracks) prefetch(id);
    },
  });
  // the title is the first thing the player hears: start fetching it right away (bytes only; decode at unlock)
  if (typeof fetch === 'function' && typeof window !== 'undefined') prefetch('title');
  return api;
}
