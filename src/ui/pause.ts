// The pause menu: Resume / Restart room / Music and Sounds quick toggles / Quit to menu.
import type { InputFrame, Rect, Services } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';
import { easeOutBack } from '../engine/math';
import { C, dimInk, highContrast, reducedMotion, syncTheme } from './theme';
import { drawText } from './text';
import { FocusNav, drawButton, drawPanel, drawToggle, type Focusable } from './widgets';
import { drawMachineIcon } from './icons';

export type PauseResult = 'resume' | 'restart' | 'quit' | null;

const W = 500;

export class PauseMenu {
  private nav: FocusNav;
  private t = 0;
  private prevMusic = 0.7;
  private prevSfx = 0.9;
  private rects = new Map<string, Rect>();

  constructor(private readonly s: Services) {
    this.nav = new FocusNav(s);
    this.layout();
    this.nav.set(this.items(), 'resume');
  }

  /** Back to the first item and replay the opening animation (when reusing one instance). */
  reset(): void {
    this.t = 0;
    this.nav.set(this.items(), 'resume');
  }

  private layout(): void {
    const h = 520;
    const x = (VIEW_W - W) / 2, y = (VIEW_H - h) / 2;
    const bw = W - 80;
    let yy = y + 150;
    for (const id of ['resume', 'restart', 'music', 'sfx', 'quit']) {
      this.rects.set(id, { x: x + 40, y: yy, w: bw, h: 56 });
      yy += id === 'restart' || id === 'sfx' ? 76 : 66;
    }
    this.rects.set('panel', { x, y, w: W, h });
  }

  private items(): Focusable[] {
    return (['resume', 'restart', 'music', 'sfx', 'quit'] as const).map((id) => ({
      id, rect: this.rects.get(id)!, kind: id === 'music' || id === 'sfx' ? 'toggle' : 'button',
    }));
  }

  update(dt: number, input: InputFrame): PauseResult {
    this.t += dt;
    if (input.pausePressed) {
      this.s.audio.sfx('uiBack');
      return 'resume';
    }
    const ev = this.nav.update(dt, input);
    if (!ev) return null;
    if (ev.type === 'back') return 'resume';
    if (ev.type === 'activate' || ev.type === 'adjust' || ev.type === 'set') {
      const id = ev.id;
      if (id === 'resume' || id === 'restart' || id === 'quit') return ev.type === 'activate' ? id : null;
      if (id === 'music') {
        const m = this.s.settings.music;
        if (m > 0) this.prevMusic = m;
        this.s.saveSettings({ music: m > 0 ? 0 : this.prevMusic || 0.7 });
      }
      if (id === 'sfx') {
        const v = this.s.settings.sfx;
        if (v > 0) this.prevSfx = v;
        this.s.saveSettings({ sfx: v > 0 ? 0 : this.prevSfx || 0.9 });
        if (v === 0) this.s.audio.sfx('uiSelect');
      }
    }
    return null;
  }

  render(ctx: CanvasRenderingContext2D): void {
    syncTheme(this.s.settings);
    const t = (k: string) => this.s.t(k);
    ctx.save();
    ctx.fillStyle = highContrast() ? 'rgba(0,0,0,0.85)' : 'rgba(8, 6, 14, 0.66)';
    ctx.globalAlpha = Math.min(1, this.t / 0.15);
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.globalAlpha = 1;
    const panel = this.rects.get('panel')!;
    const k = reducedMotion() ? 1 : easeOutBack(Math.min(1, this.t / 0.3));
    ctx.globalAlpha = reducedMotion() ? Math.min(1, this.t / 0.2) : 1;
    ctx.translate(VIEW_W / 2, VIEW_H / 2);
    ctx.scale(0.9 + 0.1 * k, 0.9 + 0.1 * k);
    ctx.translate(-VIEW_W / 2, -VIEW_H / 2);
    drawPanel(ctx, panel, { radius: 24 });
    drawMachineIcon(ctx, panel.x + panel.w - 56, panel.y + 56, 54, 'asleep', this.t);
    drawText(ctx, 'z', panel.x + panel.w - 26, panel.y + 26 - (this.t * 8) % 10, { size: 18, color: dimInk(), weight: 700 });
    drawText(ctx, t('pause.title'), panel.x + 40, panel.y + 70, { size: 48, weight: 700, color: C.ink });
    drawText(ctx, t('pause.line'), panel.x + 40, panel.y + 108, { size: 18, color: dimInk(), maxWidth: panel.w - 130 });
    const st = (id: string) => ({ focused: this.nav.isFocused(id), t: this.t, pressed: this.nav.pressed(id) });
    drawButton(ctx, this.rects.get('resume')!, t('pause.resume'), st('resume'), { primary: true, accent: C.mint });
    drawButton(ctx, this.rects.get('restart')!, t('pause.restart'), st('restart'));
    drawToggle(ctx, this.rects.get('music')!, t('pause.music'), this.s.settings.music > 0, st('music'), t('ui.on'), t('ui.off'));
    drawToggle(ctx, this.rects.get('sfx')!, t('pause.sfx'), this.s.settings.sfx > 0, st('sfx'), t('ui.on'), t('ui.off'));
    drawButton(ctx, this.rects.get('quit')!, t('pause.quit'), st('quit'), { accent: C.red });
    ctx.restore();
  }
}
