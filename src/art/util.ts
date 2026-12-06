/** Canvas helpers shared by the art module. Nothing here touches `document` at import time. */

export type Ctx = CanvasRenderingContext2D;
export const TAU = Math.PI * 2;

export const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const smooth = (t: number): number => {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
};

/** Deterministic hash → [0, 1). */
export function hash(n: number): number {
  let x = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}
export const hash2 = (a: number, b: number): number => hash(Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663));

/** Cheap smooth noise in [-1, 1] from a few sines (no tables). */
export function wobble(t: number, seed = 0): number {
  return (Math.sin(t * 1.7 + seed) * 0.5 + Math.sin(t * 2.9 + seed * 1.3) * 0.3 + Math.sin(t * 5.3 + seed * 2.1) * 0.2);
}

/** Rounded-rectangle path (does not begin a path). */
export function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  c.moveTo(x + k, y);
  c.arcTo(x + w, y, x + w, y + h, k);
  c.arcTo(x + w, y + h, x, y + h, k);
  c.arcTo(x, y + h, x, y, k);
  c.arcTo(x, y, x + w, y, k);
  c.closePath();
}

export function fillRR(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | CanvasGradient | CanvasPattern, stroke?: string, lw = 2): void {
  c.beginPath();
  rr(c, x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.lineWidth = lw;
    c.strokeStyle = stroke;
    c.stroke();
  }
}

export function circle(c: Ctx, x: number, y: number, r: number, fill?: string | CanvasGradient, stroke?: string, lw = 2): void {
  c.beginPath();
  c.arc(x, y, Math.max(0, r), 0, TAU);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.lineWidth = lw;
    c.strokeStyle = stroke;
    c.stroke();
  }
}

export function ellipse(c: Ctx, x: number, y: number, rx: number, ry: number, fill?: string | CanvasGradient, stroke?: string, lw = 2, rot = 0): void {
  c.beginPath();
  c.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), rot, 0, TAU);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (stroke) {
    c.lineWidth = lw;
    c.strokeStyle = stroke;
    c.stroke();
  }
}

export function line(c: Ctx, x1: number, y1: number, x2: number, y2: number, stroke: string, lw = 2): void {
  c.beginPath();
  c.moveTo(x1, y1);
  c.lineTo(x2, y2);
  c.lineWidth = lw;
  c.strokeStyle = stroke;
  c.stroke();
}

/** Four-point sparkle star path. */
export function sparklePath(c: Ctx, x: number, y: number, r: number, thin = 0.28): void {
  const i = r * thin;
  c.moveTo(x, y - r);
  c.quadraticCurveTo(x + i, y - i, x + r, y);
  c.quadraticCurveTo(x + i, y + i, x, y + r);
  c.quadraticCurveTo(x - i, y + i, x - r, y);
  c.quadraticCurveTo(x - i, y - i, x, y - r);
  c.closePath();
}

/** Heart path centred on (x, y), size ≈ width. */
export function heartPath(c: Ctx, x: number, y: number, s: number): void {
  const h = s / 2;
  c.moveTo(x, y + h * 0.9);
  c.bezierCurveTo(x - h * 1.3, y + h * 0.05, x - h * 0.95, y - h * 1.05, x, y - h * 0.4);
  c.bezierCurveTo(x + h * 0.95, y - h * 1.05, x + h * 1.3, y + h * 0.05, x, y + h * 0.9);
  c.closePath();
}

/** Five-point star path. */
export function starPath(c: Ctx, x: number, y: number, r: number, inner = 0.45, rot = -Math.PI / 2): void {
  for (let i = 0; i < 10; i++) {
    const a = rot + (i * Math.PI) / 5;
    const rad = i % 2 ? r * inner : r;
    if (i === 0) c.moveTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
    else c.lineTo(x + Math.cos(a) * rad, y + Math.sin(a) * rad);
  }
  c.closePath();
}

// ───────────────────────────── offscreen canvases and sprite cache

export function makeCanvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w));
  c.height = Math.max(1, Math.ceil(h));
  return c;
}

export function ctx2d(c: HTMLCanvasElement): Ctx {
  const x = c.getContext('2d');
  if (!x) throw new Error('2D canvas unavailable');
  return x;
}

/** Current device pixels per design pixel of a context (used to rasterise caches crisply). */
export function ctxScale(c: Ctx): number {
  const m = c.getTransform();
  return Math.hypot(m.a, m.b) || 1;
}

/** Quantise a raster scale so caches are reused across tiny resizes. */
export function scaleBucket(k: number): number {
  return clamp(Math.ceil(k * 4) / 4, 0.5, 3);
}

export interface Sprite {
  canvas: HTMLCanvasElement;
  /** Bounds in design px relative to the anchor. */
  x: number;
  y: number;
  w: number;
  h: number;
}

const sprites = new Map<string, Sprite>();
const SPRITE_CAP = 360;

/**
 * Get (or rasterise once) a sprite. `draw` paints in design px with the anchor at (0, 0);
 * (x, y, w, h) are the bounds to keep. `k` is the raster scale (device px per design px).
 */
export function sprite(key: string, k: number, x: number, y: number, w: number, h: number, draw: (c: Ctx, k: number) => void): Sprite {
  const kk = scaleBucket(k);
  const full = `${key}@${kk}`;
  const hit = sprites.get(full);
  if (hit) {
    // bump to most-recent so the oldest unused sprite is evicted first
    sprites.delete(full);
    sprites.set(full, hit);
    return hit;
  }
  const canvas = makeCanvas(w * kk, h * kk);
  const c = ctx2d(canvas);
  c.setTransform(kk, 0, 0, kk, -x * kk, -y * kk);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  draw(c, kk);
  const s: Sprite = { canvas, x, y, w, h };
  if (sprites.size >= SPRITE_CAP) {
    const first = sprites.keys().next().value;
    if (first !== undefined) sprites.delete(first);
  }
  sprites.set(full, s);
  return s;
}

export function blit(c: Ctx, s: Sprite, ax: number, ay: number): void {
  c.drawImage(s.canvas, ax + s.x, ay + s.y, s.w, s.h);
}

/** Number of cached sprites (debug / tests in a browser). */
export const spriteCount = (): number => sprites.size;

let blob: HTMLCanvasElement | null = null;
/** A soft round blob (black, alpha falloff), used for contact shadows. */
function blobSprite(): HTMLCanvasElement {
  if (blob) return blob;
  blob = makeCanvas(64, 64);
  const c = ctx2d(blob);
  const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(18,8,28,1)');
  g.addColorStop(0.45, 'rgba(18,8,28,0.75)');
  g.addColorStop(1, 'rgba(18,8,28,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 64, 64);
  return blob;
}

/** Soft elliptical contact shadow. Cheap: one drawImage of a cached blob. */
export function softShadow(c: Ctx, x: number, y: number, rx: number, ry: number, alpha = 0.3): void {
  if (rx <= 0 || ry <= 0 || alpha <= 0) return;
  const prev = c.globalAlpha;
  c.globalAlpha = prev * alpha;
  c.drawImage(blobSprite(), x - rx, y - ry, rx * 2, ry * 2);
  c.globalAlpha = prev;
}

let glow: HTMLCanvasElement | null = null;
/** White radial glow sprite (alpha falloff), for lights, halos and steam. */
export function glowSprite(): HTMLCanvasElement {
  if (glow) return glow;
  glow = makeCanvas(128, 128);
  const c = ctx2d(glow);
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.72)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.28)');
  g.addColorStop(0.8, 'rgba(255,255,255,0.07)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return glow;
}

let pool: HTMLCanvasElement | null = null;
/** A light pool: a bright plateau with a long soft falloff (for erasing darkness). */
export function poolSprite(): HTMLCanvasElement {
  if (pool) return pool;
  pool = makeCanvas(128, 128);
  const c = ctx2d(pool);
  const g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.3, 'rgba(255,255,255,0.92)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.85, 'rgba(255,255,255,0.14)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g;
  c.fillRect(0, 0, 128, 128);
  return pool;
}

const tinted = new Map<string, HTMLCanvasElement>();
/** The glow sprite tinted to a colour (cached per colour). */
export function tintedGlow(color: string): HTMLCanvasElement {
  const hit = tinted.get(color);
  if (hit) return hit;
  const cv = makeCanvas(128, 128);
  const c = ctx2d(cv);
  c.drawImage(glowSprite(), 0, 0);
  c.globalCompositeOperation = 'source-in';
  c.fillStyle = color;
  c.fillRect(0, 0, 128, 128);
  if (tinted.size > 64) tinted.clear();
  tinted.set(color, cv);
  return cv;
}

/** Draw a glow (any sprite) centred at (x, y) with radius r. */
export function drawGlow(c: Ctx, img: HTMLCanvasElement, x: number, y: number, r: number, alpha: number): void {
  if (alpha <= 0 || r <= 0) return;
  const prev = c.globalAlpha;
  c.globalAlpha = prev * clamp(alpha, 0, 1);
  c.drawImage(img, x - r, y - r, r * 2, r * 2);
  c.globalAlpha = prev;
}

/**
 * Drop shadow for a path, for use inside cached sprites (shadowBlur is device-px, so it is scaled by k).
 * The path is drawn far away so only its shadow lands on the canvas.
 */
export function dropShadow(c: Ctx, k: number, path: (c: Ctx) => void, blur = 8, ox = 4, oy = 5, alpha = 0.32): void {
  const FAR = 4000;
  c.save();
  c.translate(-FAR, 0);
  c.shadowColor = `rgba(20,10,30,${alpha})`;
  c.shadowBlur = blur * k;
  c.shadowOffsetX = (FAR + ox) * k;
  c.shadowOffsetY = oy * k;
  c.beginPath();
  path(c);
  c.fillStyle = '#000';
  c.fill();
  c.restore();
}
