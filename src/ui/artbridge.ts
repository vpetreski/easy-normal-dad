// Where the UI meets src/art. The art module (feat/art) will add icon helpers next to `art`; until then the UI
// draws its own fallbacks (src/ui/icons.ts) and big socks from the fallback icon.
// TODO(integrate): once feat/art lands, prefer art.drawSockIcon / drawMachineIcon / drawNose / drawHands /
// drawPizzaSlice in src/ui/icons.ts, and drop the placeholder detection below.
import type { Particles, SockPose } from '../contracts';
import * as artModule from '../art';
import { drawSockIcon } from './icons';
import { FallbackParticles } from './backdrop';

const mod = artModule as unknown as Record<string, unknown>;

/** True when the real art module is present (it exports the icon extras; the placeholder does not). */
export const realArt = typeof mod.drawSockIcon === 'function';

/** A sock drawn large for cinematics: the real art.drawSock scaled up, or the UI's fallback sock icon. */
export function drawBigSock(ctx: CanvasRenderingContext2D, pose: SockPose, scale: number): void {
  if (realArt) {
    ctx.save();
    ctx.translate(pose.x, pose.y);
    ctx.scale(scale, scale);
    artModule.art.drawSock(ctx, { ...pose, x: 0, y: 0 });
    ctx.restore();
    return;
  }
  const tilt = Math.max(-0.35, Math.min(0.35, pose.vx * 0.0015));
  drawSockIcon(ctx, pose.x, pose.y, 34 * scale, { twin: pose.variant === 'pair', angle: tilt, blink: Math.floor(pose.t * 9) % 31 === 0 });
}

/** art.createParticles(), with a fallback when the placeholder's particles draw nothing. */
export class CelebrationParticles {
  private art: Particles = artModule.art.createParticles();
  private fallback = new FallbackParticles();
  private useFallback = !realArt;

  emit(kind: 'confetti' | 'heart', x: number, y: number, n: number, speed = 260): void {
    if (!this.useFallback) {
      this.art.emit(kind, x, y, n, { speed });
      if (this.art.count === 0) this.useFallback = true;
      else return;
    }
    this.fallback.emit(kind, x, y, n, speed);
  }

  update(dt: number): void {
    this.art.update(dt);
    this.fallback.update(dt);
  }

  draw(ctx: CanvasRenderingContext2D, heart: (ctx: CanvasRenderingContext2D, x: number, y: number, s: number) => void): void {
    this.art.draw(ctx);
    this.fallback.draw(ctx, heart);
  }
}
