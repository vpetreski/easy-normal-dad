// STUB — replaced by the UI module (G4). The API the game scene and app use.
import type { AchievementId, HudState, InputFrame, PermissionPromptSpec, Services, TouchView } from '../contracts';

export interface TextOpts {
  size?: number;
  weight?: 500 | 600 | 700;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  font?: 'display' | 'mono';
  shadow?: boolean;
  maxWidth?: number;
}

export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, o: TextOpts = {}): void {
  ctx.font = `${o.weight ?? 600} ${o.size ?? 24}px ${o.font === 'mono' ? '"JetBrains Mono", monospace' : 'Fredoka, system-ui, sans-serif'}`;
  ctx.fillStyle = o.color ?? '#fff';
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.baseline ?? 'alphabetic';
  ctx.fillText(text, x, y, o.maxWidth);
}

export function drawHud(ctx: CanvasRenderingContext2D, hud: HudState, s: Services): void {
  drawText(ctx, `${hud.levelName}  ·  TAKE ${hud.take}  ·  ${hud.score}`, 20, 28, { size: 20 });
  void s;
}

export function drawTouchControls(_ctx: CanvasRenderingContext2D, _touch: TouchView): void {}

export function drawLevelIntro(ctx: CanvasRenderingContext2D, name: string, tagline: string, progress: number): void {
  ctx.globalAlpha = 1 - progress;
  drawText(ctx, name, 640, 340, { size: 56, align: 'center' });
  drawText(ctx, tagline, 640, 390, { size: 24, align: 'center' });
  ctx.globalAlpha = 1;
}

export type PromptResult = 'pending' | 'yes' | 'no' | 'timeout';

export class PermissionPrompt {
  t = 0;
  constructor(readonly spec: PermissionPromptSpec, private readonly s: Services) {}
  update(dt: number, input: InputFrame): PromptResult {
    this.t += dt;
    if (this.spec.mode === 'dad-says-no') return this.t > 2 ? 'no' : 'pending';
    if (input.yesPressed) return 'yes';
    if (input.noPressed) return 'no';
    if (this.spec.timeout && this.t > this.spec.timeout) return 'timeout';
    return 'pending';
  }
  render(ctx: CanvasRenderingContext2D): void {
    drawText(ctx, this.spec.action, 640, 360, { align: 'center', font: 'mono' });
    void this.s;
  }
}

export type PauseResult = 'resume' | 'restart' | 'quit' | null;

export class PauseMenu {
  constructor(private readonly s: Services) {}
  update(_dt: number, input: InputFrame): PauseResult {
    if (input.pausePressed || input.backPressed || input.confirmPressed) return 'resume';
    return null;
  }
  render(ctx: CanvasRenderingContext2D): void {
    drawText(ctx, this.s.t('pause.title'), 640, 360, { align: 'center', size: 48 });
  }
}

export class Toasts {
  private items: { text: string; t: number }[] = [];
  achievement(id: AchievementId, s: Services): void {
    this.items.push({ text: s.t(`ach.${id}`), t: 0 });
  }
  push(text: string): void {
    this.items.push({ text, t: 0 });
  }
  update(dt: number): void {
    for (const i of this.items) i.t += dt;
    this.items = this.items.filter((i) => i.t < 3);
  }
  render(ctx: CanvasRenderingContext2D, _s: Services): void {
    this.items.forEach((i, n) => drawText(ctx, i.text, 1260, 700 - n * 30, { align: 'right', size: 18 }));
  }
}
