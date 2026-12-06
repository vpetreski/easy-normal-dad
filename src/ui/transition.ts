// Scene transitions. Reduced motion swaps every movement for a plain fade.
import { VIEW_H, VIEW_W } from '../contracts';
import { reducedMotion } from './theme';

/** Black over the view with a circular hole: p = 0 fully open, 1 fully closed. */
export function drawIris(ctx: CanvasRenderingContext2D, p: number, cx = VIEW_W / 2, cy = VIEW_H / 2, color = '#0b0a10'): void {
  if (p <= 0) return;
  if (reducedMotion()) return drawFade(ctx, p, color);
  const maxR = Math.hypot(Math.max(cx, VIEW_W - cx), Math.max(cy, VIEW_H - cy)) + 4;
  const r = Math.max(0, (1 - p) * maxR);
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.rect(0, 0, VIEW_W, VIEW_H);
  if (r > 0.5) ctx.arc(cx, cy, r, 0, Math.PI * 2, true);
  ctx.fill('evenodd');
  if (r > 0.5) {
    ctx.strokeStyle = 'rgba(255, 127, 191, 0.65)';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawFade(ctx: CanvasRenderingContext2D, a: number, color = '#0b0a10'): void {
  if (a <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, a);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.restore();
}

/** A tiny state machine for "play an outro, then go": start(), update(dt) returns true once when finished. */
export class Outro {
  t = -1;
  constructor(public duration = 0.5) {}
  get running(): boolean {
    return this.t >= 0;
  }
  get progress(): number {
    return this.t < 0 ? 0 : Math.min(1, this.t / this.duration);
  }
  start(): void {
    if (this.t < 0) this.t = 0;
  }
  update(dt: number): boolean {
    if (this.t < 0) return false;
    const before = this.t;
    this.t += dt;
    return before < this.duration && this.t >= this.duration;
  }
}
