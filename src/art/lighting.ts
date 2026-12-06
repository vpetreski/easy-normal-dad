import type { LightDef, Vec2 } from '../contracts';
import { COLS, ROOM_X, ROOM_Y, ROWS, TILE } from '../contracts';
import { rgba } from './color';
import { type Ctx, clamp, ctx2d, drawGlow, makeCanvas, poolSprite, tintedGlow, wobble } from './util';

const W = COLS * TILE;
const H = ROWS * TILE;
const LS = 0.5; // the darkness layer is rendered at half resolution, then scaled up
const DARK = '#06051a';
const SOFT = [1, 0.78, 0.55] as const;
const ONE = [0.8] as const;

let layer: HTMLCanvasElement | null = null;
let lctx: Ctx | null = null;

function ensureLayer(): Ctx {
  if (!layer || !lctx) {
    layer = makeCanvas(W * LS, H * LS);
    lctx = ctx2d(layer);
  }
  return lctx;
}

/** Light strength with flicker (0..1 → a lamp that breathes and sometimes dips). */
export function flickerAt(l: LightDef, t: number): number {
  const f = clamp(l.flicker ?? 0, 0, 1);
  if (f <= 0) return clamp(l.intensity, 0, 1);
  const seed = l.x * 3.1 + l.y * 1.7;
  const breathe = (wobble(t * 4, seed) + 1) * 0.5; // 0..1
  const dip = Math.sin(t * 17 + seed) > 0.93 ? 0.45 : 0;
  return clamp(l.intensity * (1 - f * (0.25 * breathe + dip)), 0, 1);
}

/** Light centre in design px. Light x/y are continuous tile coordinates (5.5 = the middle of tile 5). */
export const lightPx = (l: LightDef): Vec2 => ({ x: ROOM_X + l.x * TILE, y: ROOM_Y + l.y * TILE });

function cone(c: Ctx, x: number, y: number, r: number, a: number, spread: number, inner: string, outer: string, layers: readonly number[] = SOFT): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, inner);
  g.addColorStop(0.55, inner);
  g.addColorStop(1, outer);
  c.fillStyle = g;
  for (const k of layers) {
    c.beginPath();
    c.moveTo(x, y);
    c.arc(x, y, r, a - (spread * k) / 2, a + (spread * k) / 2);
    c.closePath();
    c.fill();
  }
}

/**
 * Darkness over the room with soft light holes, then a coloured additive pass for each light's tint.
 * The darkness layer is half resolution and erased with `destination-out` sprites, so it stays cheap.
 */
export function drawLighting(c: Ctx, lights: LightDef[], darkness: number, t: number, sock?: Vec2): void {
  const d = clamp(darkness, 0, 1);
  if (d > 0.003) {
    const lx = ensureLayer();
    lx.setTransform(1, 0, 0, 1, 0, 0);
    lx.globalCompositeOperation = 'source-over';
    lx.globalAlpha = 1;
    lx.clearRect(0, 0, W * LS, H * LS);
    lx.fillStyle = rgba(DARK, d);
    lx.fillRect(0, 0, W * LS, H * LS);
    lx.globalCompositeOperation = 'destination-out';
    lx.setTransform(LS, 0, 0, LS, -ROOM_X * LS, -ROOM_Y * LS);
    const glow = poolSprite();
    for (const l of lights) {
      const I = flickerAt(l, t);
      if (I <= 0) continue;
      const p = lightPx(l), r = l.radius * TILE;
      if (l.kind === 'torch') {
        lx.globalAlpha = 1;
        cone(lx, p.x, p.y, r, l.angle ?? 0, l.spread ?? 0.7, `rgba(0,0,0,${(I * 0.42).toFixed(3)})`, 'rgba(0,0,0,0)');
        drawGlow(lx, glow, p.x, p.y, r * 0.18, I);
      } else {
        const rr = l.kind === 'monitor' ? r * 0.9 : r;
        drawGlow(lx, glow, p.x, p.y, rr, I);
        if (l.kind === 'window') drawGlow(lx, glow, p.x, p.y + r * 0.35, rr * 0.8, I * 0.6);
      }
    }
    if (sock) drawGlow(lx, glow, sock.x, sock.y - 6, 74, 0.55);
    lx.globalAlpha = 1;
    lx.globalCompositeOperation = 'source-over';
    c.drawImage(layer as HTMLCanvasElement, ROOM_X, ROOM_Y, W, H);
  }
  // colour: an additive tint per light (warm lamps, cold torch, green terminals)
  const prevOp = c.globalCompositeOperation;
  c.globalCompositeOperation = 'lighter';
  const tintK = 0.12 + d * 0.22;
  for (const l of lights) {
    const I = flickerAt(l, t);
    if (I <= 0) continue;
    const p = lightPx(l), r = l.radius * TILE;
    if (l.kind === 'torch') {
      cone(c, p.x, p.y, r, l.angle ?? 0, l.spread ?? 0.7, rgba(l.color, I * tintK * 0.9), rgba(l.color, 0), ONE);
      drawGlow(c, tintedGlow(l.color), p.x, p.y, 14, I * 0.8);
    } else {
      drawGlow(c, tintedGlow(l.color), p.x, p.y, r * 0.85, I * tintK);
    }
  }
  if (sock) drawGlow(c, tintedGlow('#ff9ccf'), sock.x, sock.y - 6, 40, 0.08 + d * 0.12);
  c.globalCompositeOperation = prevOp;
}
