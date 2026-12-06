#!/usr/bin/env node
/* global process, console, window, Buffer */
// Deterministic gameplay capture for trailers.
//
// Opens the built game with ?film (the loop only advances when we step it), drives it per a shot list, pipes the
// canvas frames inside each capture window straight into ffmpeg, renders the run's own sound offline from the audio
// event log (one stem with everything, one with sound effects only), and muxes each window to an MP4.
// Same seed -> same pixels and the same sound.
//
//   node tools/film/capture.mjs SHOTS.json OUT_DIR [--base http://localhost:4173] [--fps 60] [--size 1920x1080]
//                                                   [--only NAME]
//
// SHOTS.json: [{ "name": "normal-run", "query": "autopilot=cinematic&seed=1",
//   "goto": { "scene": "game", "params": { "difficulty": "normal", "levelIndex": 0 } },
//   "windows": [{ "name": "laundry-catch", "from": 3.5, "to": 9 }],   // sim seconds after goto
//   "input": [{ "at": 180, "frame": { "confirmPressed": true } }, { "at": 180.05, "frame": null }],
//   "end": 200 }]
import { chromium } from '@playwright/test';
import { spawn, execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2);
const [shotsPath, outDir] = args;
const opt = (k, d) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : d;
};
if (!shotsPath || !outDir) {
  console.error('usage: capture.mjs SHOTS.json OUT_DIR [--base URL] [--fps 60] [--size 1920x1080] [--only NAME]');
  process.exit(2);
}
const base = opt('--base', 'http://localhost:4173');
const fps = Number(opt('--fps', '60'));
const [W, H] = opt('--size', '1920x1080').split('x').map(Number);
const only = opt('--only', '');
const SIM_HZ = 60;
const spf = SIM_HZ / fps;
if (!Number.isInteger(spf)) throw new Error('fps must divide 60');

const shots = JSON.parse(readFileSync(shotsPath, 'utf8'));
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

function encoder(path) {
  const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'png',
    '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '12', '-pix_fmt', 'yuv420p', '-r', String(fps), path],
  { stdio: ['pipe', 'inherit', 'inherit'] });
  let failed = null;
  ff.stdin.on('error', (e) => { failed = e; });
  const done = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(failed ?? new Error(`ffmpeg ${c}`)))));
  return {
    write: (buf) => new Promise((res, rej) => {
      if (failed) return rej(failed);
      if (ff.stdin.write(buf)) res();
      else ff.stdin.once('drain', res);
    }),
    close: async () => { ff.stdin.end(); await done; },
  };
}

for (const shot of shots) {
  if (only && shot.name !== only) continue;
  const t0 = Date.now();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/?film&${shot.query ?? ''}`);
  await page.waitForFunction(() => window.__END__ !== undefined);
  if (shot.goto) await page.evaluate((g) => window.__END__.goto(g.scene, g.params), shot.goto);
  const origin = await page.evaluate(() => window.__END__.simTime());
  const cdp = await page.context().newCDPSession(page);
  const box = await page.locator('#game').boundingBox();
  const clip = { x: box.x, y: box.y, width: box.width, height: box.height, scale: 1 };
  const inputs = (shot.input ?? []).slice().sort((a, b) => a.at - b.at);
  const windows = (shot.windows ?? []).slice().sort((a, b) => a.from - b.from);
  const end = shot.end ?? Math.max(...windows.map((w) => w.to));
  const log = [];
  let t = 0; // sim seconds since goto (counted in whole steps)
  let step = 0;
  let nextLog = 0;
  let enc = null, cur = null;
  const timeline = [];
  while (t < end) {
    while (inputs.length && inputs[0].at <= t + 1e-9) {
      const next = inputs.shift();
      await page.evaluate((f) => window.__END__.setInput(f), next.frame);
    }
    const w = windows.find((x) => t + 1e-9 >= x.from && t < x.to);
    if (w && cur !== w) {
      if (enc) await enc.close();
      cur = w;
      enc = encoder(join(outDir, `${w.name}.video.mp4`));
      w.simStart = origin + t + spf / SIM_HZ; // the first frame shows the state after the next step
      w.frames = 0;
    } else if (!w && enc) {
      await enc.close();
      enc = null;
      cur = null;
    }
    if (w) {
      await page.evaluate((n) => window.__END__.step(n), spf);
      const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip });
      await enc.write(Buffer.from(data, 'base64'));
      w.frames++;
      step += spf;
    } else {
      const n = Math.max(1, Math.min(12, Math.round(((windows.find((x) => x.from > t)?.from ?? end) - t) * SIM_HZ)));
      const next = inputs[0]?.at;
      const until = next !== undefined ? Math.max(1, Math.min(n, Math.round((next - t) * SIM_HZ))) : n;
      await page.evaluate((k) => window.__END__.step(k), until);
      step += until;
    }
    t = step / SIM_HZ;
    if (step >= nextLog) {
      nextLog += 600;
      const st = await page.evaluate(() => ({ scene: window.__END__.scene(), s: window.__END__.state() }));
      timeline.push({ t: +t.toFixed(2), scene: st.scene, phase: st.s?.phase, level: st.s?.levelIndex, take: st.s?.take });
    }
  }
  if (enc) await enc.close();
  const total = await page.evaluate(() => window.__END__.simTime());
  const stems = {
    full: await page.evaluate((sec) => window.__END__.renderAudio(sec, { master: 1, music: 0.8, sfx: 1 }), total + 1),
    sfx: await page.evaluate((sec) => window.__END__.renderAudio(sec, { master: 1, music: 0, sfx: 1 }), total + 1),
  };
  for (const [k, chunks] of Object.entries(stems)) {
    writeFileSync(join(outDir, `${shot.name}.${k}.wav`), Buffer.concat(chunks.map((c) => Buffer.from(c, 'base64'))));
  }
  await page.close();
  for (const w of windows) {
    if (!w.frames) continue;
    for (const k of Object.keys(stems)) {
      execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(outDir, `${w.name}.video.mp4`),
        '-ss', w.simStart.toFixed(4), '-i', join(outDir, `${shot.name}.${k}.wav`), '-map', '0:v', '-map', '1:a',
        '-t', String(w.frames / fps), '-c:v', 'copy', '-c:a', 'pcm_s16le', join(outDir, `${w.name}.${k}.mov`)]);
    }
    log.push({ window: w.name, from: w.from, to: w.to, frames: w.frames, simStart: w.simStart });
  }
  writeFileSync(join(outDir, `${shot.name}.json`), JSON.stringify({ shot: shot.name, windows: log, timeline, errors }, null, 1));
  console.log(JSON.stringify({ shot: shot.name, windows: log.length, errors, ms: Date.now() - t0 }));
}
await browser.close();
