// The warm, dim "film set" backdrop the menu-like scenes share: a night room, a desk-lamp glow, floor boards,
// drifting lint and a vignette.
import { VIEW_H, VIEW_W } from '../contracts';
import { highContrast, reducedMotion } from './theme';

export interface BackdropOpts {
  lampX?: number;
  lampY?: number;
  warmth?: number; // 0..1
  floorY?: number;
}

export function drawBackdrop(ctx: CanvasRenderingContext2D, t: number, o: BackdropOpts = {}): void {
  const floorY = o.floorY ?? 560;
  ctx.save();
  const wall = ctx.createLinearGradient(0, 0, 0, floorY);
  wall.addColorStop(0, highContrast() ? '#07060a' : '#151024');
  wall.addColorStop(1, highContrast() ? '#0c0a12' : '#231a33');
  ctx.fillStyle = wall;
  ctx.fillRect(0, 0, VIEW_W, floorY);
  // wallpaper stripes, very faint
  if (!highContrast()) {
    ctx.fillStyle = 'rgba(255,255,255,0.018)';
    for (let x = 0; x < VIEW_W; x += 64) ctx.fillRect(x, 0, 28, floorY);
  }
  // floor boards
  const floor = ctx.createLinearGradient(0, floorY, 0, VIEW_H);
  floor.addColorStop(0, highContrast() ? '#110d0a' : '#3a2a22');
  floor.addColorStop(1, highContrast() ? '#0a0806' : '#1d1512');
  ctx.fillStyle = floor;
  ctx.fillRect(0, floorY, VIEW_W, VIEW_H - floorY);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)';
  ctx.lineWidth = 2;
  for (let i = 1; i < 6; i++) {
    const y = floorY + Math.pow(i / 6, 1.6) * (VIEW_H - floorY);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(VIEW_W, y);
    ctx.stroke();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.fillRect(0, floorY - 6, VIEW_W, 6);
  // lamp glow
  const lx = o.lampX ?? 220, ly = o.lampY ?? 130;
  const warmth = o.warmth ?? 1;
  const flick = reducedMotion() ? 1 : 0.96 + Math.sin(t * 7.3) * 0.015 + Math.sin(t * 2.1) * 0.02;
  const glow = ctx.createRadialGradient(lx, ly, 10, lx, ly, 620 * flick);
  glow.addColorStop(0, `rgba(255, 196, 120, ${0.32 * warmth})`);
  glow.addColorStop(0.4, `rgba(255, 150, 90, ${0.12 * warmth})`);
  glow.addColorStop(1, 'rgba(255, 120, 80, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // cold phone-torch accent on the other side
  const cold = ctx.createRadialGradient(VIEW_W - 160, 90, 10, VIEW_W - 160, 90, 420);
  cold.addColorStop(0, 'rgba(140, 190, 255, 0.10)');
  cold.addColorStop(1, 'rgba(140, 190, 255, 0)');
  ctx.fillStyle = cold;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // drifting lint
  if (!highContrast()) {
    for (let i = 0; i < 26; i++) {
      const seed = i * 97.31;
      const sp = 6 + (i % 5) * 3;
      const x = (seed * 13.7 + (reducedMotion() ? 0 : t * sp)) % (VIEW_W + 40) - 20;
      const y = (seed * 7.1) % floorY + (reducedMotion() ? 0 : Math.sin(t * 0.7 + i) * 12);
      ctx.fillStyle = `rgba(255, 236, 210, ${0.06 + (i % 4) * 0.03})`;
      ctx.beginPath();
      ctx.arc(x, y, 1.5 + (i % 3), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  drawVignette(ctx);
  ctx.restore();
}

export function drawVignette(ctx: CanvasRenderingContext2D, strength = 0.6): void {
  const v = ctx.createRadialGradient(VIEW_W / 2, VIEW_H / 2, VIEW_H * 0.35, VIEW_W / 2, VIEW_H / 2, VIEW_W * 0.75);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, `rgba(0,0,0,${highContrast() ? 0.2 : strength})`);
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
}

/** Simple confetti/hearts used when the art module's particles draw nothing (placeholder art). */
export interface FallbackParticle {
  x: number; y: number; vx: number; vy: number; life: number; max: number; kind: 'confetti' | 'heart'; rot: number; vr: number; color: string;
}

const CONFETTI = ['#ff7fbf', '#ffd34d', '#6fe3c1', '#7cc4ff', '#fff4e6', '#ff9a6b'];

export class FallbackParticles {
  items: FallbackParticle[] = [];
  emit(kind: 'confetti' | 'heart', x: number, y: number, n: number, speed = 260): void {
    for (let i = 0; i < n; i++) {
      const a = kind === 'heart' ? -Math.PI / 2 + (Math.random() - 0.5) * 1.2 : Math.random() * Math.PI * 2;
      const sp = speed * (0.4 + Math.random() * 0.8);
      this.items.push({
        x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - (kind === 'confetti' ? 160 : 40),
        life: 0, max: kind === 'heart' ? 1.8 + Math.random() : 2.4 + Math.random() * 1.4, kind,
        rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10, color: CONFETTI[i % CONFETTI.length]!,
      });
    }
  }
  update(dt: number): void {
    for (const p of this.items) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'confetti') {
        p.vy += 380 * dt;
        p.vx *= Math.pow(0.4, dt);
        p.vy = Math.min(p.vy, 160);
      } else {
        p.vy -= 20 * dt;
        p.vx *= Math.pow(0.3, dt);
      }
      p.rot += p.vr * dt;
    }
    this.items = this.items.filter((p) => p.life < p.max);
  }
  draw(ctx: CanvasRenderingContext2D, heart: (ctx: CanvasRenderingContext2D, x: number, y: number, s: number) => void): void {
    for (const p of this.items) {
      const a = Math.min(1, (p.max - p.life) / 0.5);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(p.x, p.y);
      if (p.kind === 'heart') heart(ctx, 0, 0, 22);
      else {
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-5, -3, 10, 6 * Math.abs(Math.cos(p.rot * 1.3)) + 1);
      }
      ctx.restore();
    }
  }
}
