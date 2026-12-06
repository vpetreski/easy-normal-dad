// Offline render of an event log through the same graph as live play (for the trailer, rendered frame by frame
// from a deterministic replay). Music starts exactly at its event time (buffers are decoded before rendering).
import type { AudioEvent, LoopId, MusicId, SfxId, Take } from '../contracts';
import { Engine } from './engine';
import type { LoopVoice } from './loops';
import { Loader, MANIFEST, VOICE_FILES } from './music';

export interface OfflineOpts {
  sampleRate?: number;
  volumes?: { master?: number; music?: number; sfx?: number };
}

type OfflineCtor = new (channels: number, length: number, sampleRate: number) => OfflineAudioContext;

/** Replays `events` into a buffer of `durationSeconds`: music with its crossfades and loop points, tension, ducks,
 *  SFX (with the logged variant, jitter and seed), screams and loops with their volume and rate changes. */
export async function renderOffline(events: AudioEvent[], durationSeconds: number, opts: OfflineOpts = {}): Promise<AudioBuffer> {
  const g = globalThis as unknown as { OfflineAudioContext?: OfflineCtor; webkitOfflineAudioContext?: OfflineCtor };
  const OAC = g.OfflineAudioContext ?? g.webkitOfflineAudioContext;
  if (!OAC) throw new Error('renderOffline: no OfflineAudioContext in this environment');
  const sr = opts.sampleRate ?? 48000;
  const ctx = new OAC(2, Math.max(1, Math.ceil(durationSeconds * sr)), sr);
  const engine = new Engine(ctx);
  engine.setVolumes({ master: 1, music: 1, sfx: 1, ...opts.volumes }, 0);
  const loader = new Loader(16);
  const music = [...new Set(events.filter((e) => e.kind === 'music').map((e) => e.id as MusicId))].filter((id) => id in MANIFEST.tracks);
  const buffers = new Map<MusicId, AudioBuffer>();
  await Promise.all(music.map(async (id) => buffers.set(id, await loader.load(ctx, `music:${id}`))));
  await Promise.all(VOICE_FILES.map(async (id) => {
    try {
      engine.voices.set(id, await loader.load(ctx, `voice:${id}`));
    } catch {
      // the synthesized fallbacks play instead
    }
  }));
  replay(engine, events, durationSeconds, buffers);
  return new Promise<AudioBuffer>((resolve, reject) => {
    ctx.oncomplete = (e) => resolve(e.renderedBuffer);
    const p = ctx.startRendering() as Promise<AudioBuffer> | undefined;
    if (p && typeof p.then === 'function') p.then(resolve, reject);
  });
}

/** Schedules every event on `engine` at its own time (exported for tests with a fake engine). */
export function replay(engine: Engine, events: AudioEvent[], duration: number, buffers: Map<MusicId, AudioBuffer>): void {
  const loops = new Map<number, LoopVoice>();
  const sorted = [...events].sort((a, b) => a.t - b.t);
  for (const e of sorted) {
    const t = Math.max(0, e.t);
    if (t >= duration) break;
    const o = e.opts ?? {};
    switch (e.kind) {
      case 'music': {
        const id = e.id as MusicId;
        const buf = buffers.get(id);
        if (buf && !engine.isPlaying(id, t)) engine.playMusic(id, buf, MANIFEST.tracks[id], o.fade ?? 1.2, t);
        break;
      }
      case 'musicStop':
        engine.stopMusic(o.fade ?? 1, t);
        break;
      case 'tension':
        engine.setTension(o.x ?? 0, t);
        break;
      case 'duck':
        engine.duck(o.amount ?? 0.5, o.seconds ?? 1, t);
        break;
      case 'sfx':
        engine.sfx(e.id as SfxId, {
          volume: o.volume ?? 1, pitch: o.pitch ?? 1, pan: o.pan ?? 0, variant: o.variant ?? 0, jitter: o.jitter ?? 1,
          seed: o.seed ?? 1,
        }, t);
        break;
      case 'scream':
        engine.scream((o.take ?? 4) as Take, t);
        break;
      case 'loop': {
        const h = o.handle ?? 0;
        if (o.update) {
          const v = loops.get(h);
          if (v && o.volume !== undefined) v.setVolume(o.volume, o.ramp ?? 0.1, t);
          if (v && o.rate !== undefined) v.setRate(o.rate, o.ramp ?? 0.1, t);
        } else {
          loops.set(h, engine.loop(e.id as LoopId, o.volume ?? 1, o.rate ?? 1, t, o.seed ?? h));
        }
        break;
      }
      case 'loopStop': {
        const h = o.handle ?? 0;
        loops.get(h)?.stop(o.fade ?? 0.3, t);
        loops.delete(h);
        break;
      }
    }
  }
}
