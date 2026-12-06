// Toasts: achievements slide in at the top right (icon, title, line); plain text toasts too. Queued, at most
// three on screen.
import type { AchievementId, Services } from '../contracts';
import { VIEW_W } from '../contracts';
import { easeOutBack, easeOutCubic } from '../engine/math';
import { C, dimInk, highContrast, reducedMotion, syncTheme } from './theme';
import { drawText, measureText } from './text';
import { roundRect } from './widgets';
import { drawAchievementIcon } from './icons';

interface Toast {
  kind: 'ach' | 'text';
  /** Achievement toasts keep only the id: their text is resolved at render, in the current language. */
  id?: AchievementId;
  title: string;
  t: number;
}

const DURATION = { ach: 4.2, text: 2.6 } as const;
const IN = 0.4, OUT = 0.35;

export class Toasts {
  private queue: Toast[] = [];
  private active: Toast[] = [];

  achievement(id: AchievementId, _s?: Services): void {
    this.queue.push({ kind: 'ach', id, title: '', t: 0 });
  }

  push(text: string): void {
    this.queue.push({ kind: 'text', title: text, t: 0 });
  }

  get count(): number {
    return this.queue.length + this.active.length;
  }

  update(dt: number): void {
    while (this.active.length < 3 && this.queue.length) this.active.push(this.queue.shift()!);
    for (const a of this.active) a.t += dt;
    this.active = this.active.filter((a) => a.t < DURATION[a.kind]);
  }

  render(ctx: CanvasRenderingContext2D, s: Services): void {
    if (!this.active.length) return;
    syncTheme(s.settings);
    let y = 52;
    for (const a of this.active) {
      const dur = DURATION[a.kind];
      const inP = Math.min(1, a.t / IN);
      const outP = Math.max(0, (a.t - (dur - OUT)) / OUT);
      const rm = reducedMotion();
      const alpha = rm ? Math.min(inP, 1 - outP) : Math.min(1, inP * 2) * (1 - outP);
      const slide = rm ? 0 : (1 - easeOutBack(inP)) * 440 + easeOutCubic(outP) * 440;
      const h = a.kind === 'ach' ? 104 : 60;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      if (a.kind === 'ach') {
        const w = 560, x = VIEW_W - 16 - w + slide;
        this.panel(ctx, x, y, w, h, C.yellow);
        ctx.save();
        roundRect(ctx, x + 14, y + 14, 76, 76, 16);
        ctx.fillStyle = 'rgba(255, 211, 77, 0.14)';
        ctx.fill();
        ctx.restore();
        drawAchievementIcon(ctx, a.id!, x + 52, y + 52, 60, a.t);
        drawText(ctx, s.t('ach.unlocked'), x + 106, y + 28, { size: 18, weight: 600, color: C.yellow });
        drawText(ctx, s.t(`ach.${a.id!}`), x + 106, y + 58, { size: 26, weight: 700, maxWidth: w - 122 });
        drawText(ctx, s.t(`ach.${a.id!}.desc`), x + 106, y + 88, { size: 22, weight: 500, color: dimInk(), maxWidth: w - 122 });
      } else {
        const w = Math.min(700, measureText(ctx, a.title, { size: 24, weight: 600 }) + 44), x = VIEW_W - 16 - w + slide;
        this.panel(ctx, x, y, w, h, C.pink);
        drawText(ctx, a.title, x + 22, y + h / 2 + 1, { size: 24, weight: 600, baseline: 'middle', maxWidth: w - 44 });
      }
      ctx.restore();
      y += h + 10;
    }
  }

  private panel(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, accent: string): void {
    ctx.fillStyle = 'rgba(0,0,0,0.4)';
    roundRect(ctx, x + 2, y + 5, w, h, 16);
    ctx.fill();
    roundRect(ctx, x, y, w, h, 16);
    ctx.fillStyle = highContrast() ? '#000' : 'rgba(27, 21, 38, 0.96)';
    ctx.fill();
    ctx.lineWidth = highContrast() ? 3 : 2;
    ctx.strokeStyle = accent;
    ctx.stroke();
    ctx.fillStyle = accent;
    ctx.save();
    roundRect(ctx, x, y, w, h, 16);
    ctx.clip();
    ctx.fillRect(x, y, 6, h);
    ctx.restore();
  }
}
