#!/usr/bin/env node
/* global process, console, window, Buffer */
// Deterministic gameplay capture for the trailer.
//
// Opens the built game with ?film (the loop only advances when we step it), drives it per a shot list, saves one PNG
// per frame from the canvas, renders the run's own sound offline from the audio event log, and muxes each shot to an
// MP4 with ffmpeg. Same seed -> same pixels and the same sound.
//
//   node tools/film/capture.mjs SHOTS.json OUT_DIR [--base http://localhost:4173] [--fps 60] [--size 1920x1080]
//
// SHOTS.json: [{ "name": "laundry-catch", "query": "autopilot=cinematic&seed=1",
//               "goto": { "scene": "game", "params": { "difficulty": "normal", "levelIndex": 0 } },
//               "skip": 1.0, "seconds": 8, "input": null }]
// `skip` seconds run before capture starts; `input` (optional) is a list of { "at": s, "frame": {...InputFrame} }.
import { chromium } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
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
const stepsPerFrame = SIM_HZ / fps;
if (!Number.isInteger(stepsPerFrame)) throw new Error('fps must divide 60');

const shots = JSON.parse(readFileSync(shotsPath, 'utf8'));
mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });

for (const shot of shots) {
  if (only && shot.name !== only) continue;
  const t0 = Date.now();
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${base}/?film&${shot.query ?? ''}`);
  await page.waitForFunction(() => window.__END__ !== undefined);
  await page.evaluate((g) => window.__END__.goto(g.scene, g.params), shot.goto);
  const skipSteps = Math.round((shot.skip ?? 0) * SIM_HZ);
  const inputs = (shot.input ?? []).slice().sort((a, b) => a.at - b.at);
  const applyInputs = async (simT) => {
    while (inputs.length && inputs[0].at <= simT) {
      const next = inputs.shift();
      await page.evaluate((f) => window.__END__.setInput(f), next.frame);
    }
  };
  // run the skip in chunks so input changes inside it still land
  let simT = 0;
  for (let done = 0; done < skipSteps; done += 6) {
    await applyInputs(simT);
    await page.evaluate((n) => window.__END__.step(n), Math.min(6, skipSteps - done));
    simT += Math.min(6, skipSteps - done) / SIM_HZ;
  }
  const startSim = await page.evaluate(() => window.__END__.simTime());
  const dir = join(outDir, shot.name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const frames = Math.round(shot.seconds * fps);
  // CDP capture with optimizeForSpeed: ~5x faster than locator.screenshot at 1080p, still lossless PNG.
  const cdp = await page.context().newCDPSession(page);
  const box = await page.locator('#game').boundingBox();
  const clip = { x: box.x, y: box.y, width: box.width, height: box.height, scale: 1 };
  for (let f = 0; f < frames; f++) {
    await applyInputs(simT);
    await page.evaluate((n) => window.__END__.step(n), stepsPerFrame);
    simT += stepsPerFrame / SIM_HZ;
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip, captureBeyondViewport: false });
    writeFileSync(join(dir, `f${String(f).padStart(5, '0')}.png`), Buffer.from(data, 'base64'));
  }
  const endSim = await page.evaluate(() => window.__END__.simTime());
  const chunks = await page.evaluate((sec) => window.__END__.renderAudio(sec), endSim + 0.5);
  const wav = Buffer.concat(chunks.map((c) => Buffer.from(c, 'base64')));
  writeFileSync(join(dir, 'audio.wav'), wav);
  const state = await page.evaluate(() => window.__END__.state());
  writeFileSync(join(dir, 'state.json'), JSON.stringify(state, null, 1));
  await page.close();
  // The first captured frame shows sim time startSim + 1/fps; cut the audio there.
  const audioStart = (startSim + stepsPerFrame / SIM_HZ).toFixed(4);
  const mp4 = join(outDir, `${shot.name}.mp4`);
  execFileSync('ffmpeg', [
    '-y', '-loglevel', 'error',
    '-framerate', String(fps), '-i', join(dir, 'f%05d.png'),
    '-ss', audioStart, '-i', join(dir, 'audio.wav'),
    '-map', '0:v', '-map', '1:a', '-t', String(frames / fps),
    '-c:v', 'libx264', '-preset', 'slow', '-crf', '14', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-b:a', '256k', '-ar', '48000', mp4,
  ]);
  console.log(JSON.stringify({ shot: shot.name, frames, startSim, endSim, phase: state?.phase, errors, ms: Date.now() - t0, mp4 }));
}
await browser.close();
