// The music manifest and the loader: lazy fetch, decode with a codec fallback, a small decoded cache.
import type { MusicId } from '../contracts';
import manifestJson from './music-manifest.json';

export interface TrackInfo {
  files: { m4a: string; webm: string };
  bpm: number;
  loop: boolean;
  /** Level tracks take the tension low-pass; menus, victory and credits stay open. */
  level: boolean;
  duration: number;
  loopStart?: number;
  loopEnd?: number;
  bars?: number;
  bytes: { m4a: number; webm: number };
}

export interface MusicManifest {
  version: number;
  loudness_lufs: number;
  true_peak_dbtp: number;
  tracks: Record<MusicId, TrackInfo>;
}

export const MANIFEST = manifestJson as unknown as MusicManifest;

export const MUSIC_IDS: readonly MusicId[] = ['title', 'laundry', 'house', 'office', 'dad', 'boss', 'victory', 'credits'];

/** The track most likely to be wanted next: fetched (not decoded) in the background when one starts. */
export const NEXT_TRACK: Partial<Record<MusicId, MusicId>> = {
  title: 'laundry',
  laundry: 'house',
  house: 'office',
  office: 'boss',
  dad: 'boss',
  boss: 'victory',
  victory: 'credits',
};

export const VOICE_FILES = ['scream-1', 'scream-2', 'scream-3', 'scream-4', 'cheer'] as const;
export type VoiceId = (typeof VOICE_FILES)[number];

type Format = 'm4a' | 'webm';

function baseUrl(): string {
  try {
    return import.meta.env?.BASE_URL ?? '/';
  } catch {
    return '/';
  }
}

/** Formats in the order to try: AAC first where the browser says it plays it (Safari/iOS, Chrome, Edge, most
 *  Firefox), Opus otherwise; whichever fails to decode falls back to the other. */
export function formatOrder(): Format[] {
  try {
    const a = typeof document !== 'undefined' ? document.createElement('audio') : null;
    if (a && a.canPlayType('audio/mp4; codecs="mp4a.40.2"') === '' && a.canPlayType('audio/webm; codecs="opus"') !== '') {
      return ['webm', 'm4a'];
    }
  } catch {
    // no DOM: keep the default
  }
  return ['m4a', 'webm'];
}

function decode(ctx: BaseAudioContext, data: ArrayBuffer): Promise<AudioBuffer> {
  // the callback form too: old Safari's decodeAudioData returns no promise
  return new Promise<AudioBuffer>((resolve, reject) => {
    const p = ctx.decodeAudioData(data, resolve, reject) as Promise<AudioBuffer> | undefined;
    if (p && typeof p.then === 'function') p.then(resolve, reject);
  });
}

async function fetchBytes(path: string): Promise<ArrayBuffer> {
  const res = await fetch(baseUrl() + path);
  if (!res.ok) throw new Error(`audio: ${path} ${res.status}`);
  return res.arrayBuffer();
}

/** Fetches and decodes files by logical name, trying each format; keeps raw bytes of prefetched files until
 *  decoded and the decoded buffers of the last few tracks used. */
export class Loader {
  private bytes = new Map<string, Promise<{ fmt: Format; data: ArrayBuffer }>>();
  private decoded = new Map<string, AudioBuffer>();
  private pending = new Map<string, Promise<AudioBuffer>>();
  private order: Format[] = formatOrder();

  constructor(private keep = 4) {}

  private paths(key: string): Record<Format, string> {
    const [kind, id] = key.split(':') as [string, string];
    if (kind === 'music') return MANIFEST.tracks[id as MusicId].files;
    return { m4a: `audio/voice/${id}.m4a`, webm: `audio/voice/${id}.webm` };
  }

  /** Download (no decode) so the first play only pays the decode. */
  prefetch(key: string, fmt: Format = this.order[0]!): Promise<{ fmt: Format; data: ArrayBuffer }> {
    const k = `${key}|${fmt}`;
    let p = this.bytes.get(k);
    if (!p) {
      p = fetchBytes(this.paths(key)[fmt]).then((data) => ({ fmt, data }));
      p.catch(() => this.bytes.delete(k));
      this.bytes.set(k, p);
    }
    return p;
  }

  get(key: string): AudioBuffer | undefined {
    const b = this.decoded.get(key);
    if (b) {
      this.decoded.delete(key); // refresh LRU position
      this.decoded.set(key, b);
    }
    return b;
  }

  load(ctx: BaseAudioContext, key: string): Promise<AudioBuffer> {
    const have = this.get(key);
    if (have) return Promise.resolve(have);
    let p = this.pending.get(key);
    if (p) return p;
    p = (async () => {
      let last: unknown = null;
      for (const fmt of this.order) {
        try {
          const { data } = await this.prefetch(key, fmt);
          const buf = await decode(ctx, data.slice(0));
          this.bytes.delete(`${key}|${fmt}`);
          this.decoded.set(key, buf);
          while (this.decoded.size > this.keep) this.decoded.delete(this.decoded.keys().next().value as string);
          return buf;
        } catch (e) {
          last = e;
        }
      }
      throw last ?? new Error(`audio: cannot load ${key}`);
    })();
    this.pending.set(key, p);
    p.then(
      () => this.pending.delete(key),
      () => this.pending.delete(key),
    );
    return p;
  }
}
