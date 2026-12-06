/**
 * Browser check of the audio module (Chromium and WebKit via Playwright, on the Vite dev server):
 *   1. every music and voice file decodes with decodeAudioData, per format;
 *   2. the live path: music asked for before the unlock starts at the unlock (a real click), loops on its loop
 *      points, crossfades to another track, and the same id again is a no-op;
 *   3. renderOffline() of a demo event log (every SFX, the four screams, the three loops with rate and volume
 *      changes, a music crossfade, tension and a duck) and of the title crossing its loop point;
 * and writes the renders as WAVs for analysis (tools/audio/analyze.py).
 *
 *   node tools/audio/browser-check.ts OUT_DIR
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium, webkit, type Browser } from '@playwright/test';
import { createServer } from 'vite';

const out = resolve(process.argv[2] ?? 'audio-check');
mkdirSync(out, { recursive: true });

const server = await createServer({ server: { port: 5199, strictPort: true }, logLevel: 'error' });
await server.listen();
const base = 'http://localhost:5199';

async function check(name: string, launch: () => Promise<Browser>): Promise<void> {
  const browser = await launch();
  const page = await browser.newPage();
  // an empty page on the dev server's origin (the game's own pages would start the game)
  await page.route('**/__audio_check.html', (r) => r.fulfill({ contentType: 'text/html', body: '<!doctype html><title>audio</title><body></body>' }));
  await page.goto(`${base}/__audio_check.html`);
  const result = await page.evaluate(async () => {
    const mod = await import('/src/audio/index.ts' as string);
    const music = await import('/src/audio/music.ts' as string);
    const decoded: Record<string, string> = {};
    const ctx = new OfflineAudioContext(2, 1, 48000);
    const files: string[] = [];
    for (const t of Object.values(mod.MUSIC_MANIFEST.tracks) as { files: { m4a: string; webm: string } }[]) files.push(t.files.m4a, t.files.webm);
    for (const v of music.VOICE_FILES as string[]) files.push(`audio/voice/${v}.m4a`, `audio/voice/${v}.webm`);
    for (const f of files) {
      try {
        const data = await (await fetch('/' + f)).arrayBuffer();
        const b = await ctx.decodeAudioData(data);
        decoded[f] = `${b.duration.toFixed(3)}s ${b.sampleRate}Hz ${b.numberOfChannels}ch`;
      } catch (e) {
        decoded[f] = `FAIL ${String(e)}`;
      }
    }
    const sfx = ['step', 'dash', 'bump', 'coin', 'button', 'brick', 'pick', 'massage', 'snore', 'machineAlert',
      'machineCharge', 'machineSpin', 'machineThud', 'machineLose', 'dryerWake', 'hide', 'unhide', 'sniff', 'slip',
      'clapper', 'prompt', 'promptYes', 'promptNo', 'pizza', 'door', 'reunion', 'levelClear', 'gameOver', 'uiMove',
      'uiSelect', 'uiBack', 'typing', 'achievement', 'cheer'];
    // the demo log: the SFX one by one over silence (t 1..), then screams, loops, music with tension and duck
    const ev: { t: number; kind: string; id: string; opts?: Record<string, number> }[] = [];
    let t = 0.5;
    const marks: Record<string, number> = {};
    for (const id of sfx) {
      marks[id] = t;
      ev.push({ t, kind: 'sfx', id, opts: { volume: 1, pitch: 1, pan: 0, variant: 0, jitter: 1, seed: 5 } });
      t += ['massage', 'snore', 'reunion', 'levelClear', 'gameOver', 'door', 'achievement'].includes(id) ? 2.2 : 1.0;
    }
    for (const take of [1, 2, 3, 4]) {
      marks[`scream${take}`] = t;
      ev.push({ t, kind: 'scream', id: `take${take}`, opts: { take } });
      t += 3.6;
    }
    for (const [i, id] of ['washerRumble', 'dryerHum', 'spinCycle'].entries()) {
      marks[id] = t;
      ev.push({ t, kind: 'loop', id, opts: { handle: i + 1, volume: 0.8, rate: 1, seed: 1 } });
      ev.push({ t: t + 1.5, kind: 'loop', id, opts: { handle: i + 1, update: 1, rate: 1.8, ramp: 1 } });
      ev.push({ t: t + 2.5, kind: 'loop', id, opts: { handle: i + 1, update: 1, volume: 0.3, ramp: 0.5 } });
      ev.push({ t: t + 3.5, kind: 'loopStop', id, opts: { handle: i + 1, fade: 0.4 } });
      t += 4.5;
    }
    marks.music = t;
    ev.push({ t, kind: 'music', id: 'laundry', opts: { fade: 1 } });
    ev.push({ t: t + 4, kind: 'tension', id: 'tension', opts: { x: 1 } });
    ev.push({ t: t + 8, kind: 'duck', id: 'duck', opts: { amount: 0.7, seconds: 1.5 } });
    ev.push({ t: t + 8, kind: 'scream', id: 'take4', opts: { take: 4 } });
    ev.push({ t: t + 12, kind: 'tension', id: 'tension', opts: { x: 0 } });
    ev.push({ t: t + 16, kind: 'music', id: 'boss', opts: { fade: 2 } });
    ev.push({ t: t + 24, kind: 'musicStop', id: 'boss', opts: { fade: 2 } });
    const demo = await mod.renderOffline(ev, t + 27, { sampleRate: 48000 });
    const wavDemo = mod.audioBufferToWav(demo);
    // the title from its loop start, across its loop point and 6 s beyond
    const title = mod.MUSIC_MANIFEST.tracks.title;
    const loopLen = title.loopEnd - title.loopStart;
    const seam = await mod.renderOffline([{ t: 0, kind: 'music', id: 'title', opts: { fade: 0.01 } }], loopLen + 6, { sampleRate: 48000 });
    const wavSeam = mod.audioBufferToWav(seam);
    const b64 = (ab: ArrayBuffer) => {
      let s = '';
      const u = new Uint8Array(ab);
      for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000));
      return btoa(s);
    };
    return { decoded, marks, loopLen, demo: b64(wavDemo), seam: b64(wavSeam) };
  });
  // the live path, through a real click
  await page.evaluate(async () => {
    const w = window as unknown as { __starts: { dur: number; loop: boolean; ls: number; le: number; args: number[] }[]; __audio: unknown };
    w.__starts = [];
    const orig = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (this: AudioBufferSourceNode, ...args: number[]) {
      if (this.buffer && this.buffer.duration > 5) w.__starts.push({ dur: this.buffer.duration, loop: this.loop, ls: this.loopStart, le: this.loopEnd, args });
      return orig.apply(this, args as [number?, number?, number?]);
    };
    const mod = await import('/src/audio/index.ts' as string);
    const audio = mod.createAudio();
    w.__audio = audio;
    audio.playMusic('title');
    document.body.innerHTML = '<button id="go" style="width:200px;height:100px">go</button>';
    document.getElementById('go')!.addEventListener('click', () => { void audio.unlock(); });
  });
  await page.click('#go');
  await page.waitForFunction(() => (window as unknown as { __starts: unknown[] }).__starts.length >= 1, null, { timeout: 15000 });
  const live = await page.evaluate(async () => {
    const w = window as unknown as { __starts: { dur: number; loop: boolean; ls: number; le: number; args: number[] }[]; __audio: { playMusic(id: string, f?: number): void; unlocked: boolean; events: unknown[] } };
    const a = w.__audio;
    a.playMusic('title'); // same id: no-op
    a.playMusic('laundry', 1);
    const t0 = performance.now();
    while (w.__starts.length < 2 && performance.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 50));
    a.playMusic('laundry', 1); // no-op
    await new Promise((r) => setTimeout(r, 300));
    return { unlocked: a.unlocked, starts: w.__starts, events: a.events.length };
  });
  console.log(`${name} live: unlocked=${live.unlocked} starts=${JSON.stringify(live.starts)} events=${live.events}`);
  writeFileSync(resolve(out, `${name}-demo.wav`), Buffer.from(result.demo, 'base64'));
  writeFileSync(resolve(out, `${name}-seam.wav`), Buffer.from(result.seam, 'base64'));
  writeFileSync(resolve(out, `${name}-report.json`), JSON.stringify({ decoded: result.decoded, marks: result.marks, loopLen: result.loopLen }, null, 1));
  const fails = Object.entries(result.decoded).filter(([, v]) => v.startsWith('FAIL'));
  console.log(`${name}: ${Object.keys(result.decoded).length - fails.length}/${Object.keys(result.decoded).length} files decode; loop ${result.loopLen.toFixed(3)} s`);
  for (const [f, v] of fails) console.log(`  ${f}: ${v}`);
  await browser.close();
}

try {
  await check('chromium', () => chromium.launch());
  await check('webkit', () => webkit.launch());
} finally {
  await server.close();
}
