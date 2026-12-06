// The pause menu: Resume / Restart room / Music and Sounds quick toggles / Quit to menu. Restart is left out when
// the scene says it is not allowed (a room already cleared, wrapped or lost must not restart).
import type { InputFrame, Rect, Services } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';
import { easeOutBack } from '../engine/math';
import { C, dimInk, highContrast, reducedMotion, syncTheme } from './theme';
import { drawText } from './text';
import { FocusNav, drawButton, drawLangPill, drawPanel, drawToggle, hitRect, type Focusable } from './widgets';
import { langShortcut, toggleLang } from './uiinput';

export type PauseResult = 'resume' | 'restart' | 'quit' | null;

const W = 560;
const IDS = ['resume', 'restart', 'music', 'sfx', 'quit'] as const;

export class PauseMenu {
  private nav: FocusNav;
  private t = 0;
  private prevMusic = 0.7;
  private prevSfx = 0.9;
  private rects = new Map<string, Rect>();
  private readonly ids: readonly (typeof IDS)[number][];

  constructor(private readonly s: Services, opts: { restart?: boolean } = {}) {
    this.ids = opts.restart === false ? IDS.filter((id) => id !== 'restart') : IDS;
    this.nav = new FocusNav(s);
    this.layout();
    this.nav.set(this.items(), 'resume');
  }

  /** Back to the first item and replay the opening animation (when reusing one instance). */
  reset(): void {
    this.t = 0;
    this.nav.set(this.items(), 'resume');
  }

  /** Restart room is offered. */
  get canRestart(): boolean {
    return this.ids.includes('restart');
  }

  private layout(): void {
    const h = this.canRestart ? 660 : 568;
    const x = (VIEW_W - W) / 2, y = (VIEW_H - h) / 2;
    const bw = W - 72;
    let yy = y + 136;
    for (const id of this.ids) {
      this.rects.set(id, { x: x + 36, y: yy, w: bw, h: 84 });
      yy += id === 'restart' || id === 'sfx' ? 100 : 92;
    }
    this.rects.set('panel', { x, y, w: W, h });
    this.rects.set('lang', { x: x + W - 36 - 150, y: y + 30, w: 150, h: 64 });
  }

  private items(): Focusable[] {
    const items: Focusable[] = this.ids.map((id) => ({
      id, rect: this.rects.get(id)!, kind: id === 'music' || id === 'sfx' ? 'toggle' : 'button',
    }));
    items.push({ id: 'lang', rect: this.rects.get('lang')!, kind: 'button' });
    return items;
  }

  /** Tap targets in design px (?debug tests check they are finger-sized). */
  get targets(): { id: string; x: number; y: number; w: number; h: number }[] {
    return this.nav.items.map((x) => ({ id: x.id, ...hitRect(x.rect) }));
  }

  update(dt: number, input: InputFrame): PauseResult {
    this.t += dt;
    langShortcut(this.s);
    if (input.pausePressed) {
      this.s.audio.sfx('uiBack');
      return 'resume';
    }
    const ev = this.nav.update(dt, input);
    if (!ev) return null;
    if (ev.type === 'back') return 'resume';
    if (ev.type === 'activate' || ev.type === 'adjust' || ev.type === 'set') {
      const id = ev.id;
      if (id === 'restart' && !this.canRestart) return null;
      if (id === 'resume' || id === 'restart' || id === 'quit') return ev.type === 'activate' ? id : null;
      if (id === 'lang') toggleLang(this.s);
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
    drawText(ctx, t('pause.title'), panel.x + 36, panel.y + 72, { size: 50, weight: 700, color: C.ink, maxWidth: panel.w - 240 });
    drawText(ctx, t('pause.line'), panel.x + 36, panel.y + 114, { size: 22, color: dimInk(), maxWidth: panel.w - 72 });
    drawLangPill(ctx, this.rects.get('lang')!, this.s.settings.lang, { focused: this.nav.isFocused('lang'), t: this.t });
    const st = (id: string) => ({ focused: this.nav.isFocused(id), t: this.t, pressed: this.nav.pressed(id) });
    drawButton(ctx, this.rects.get('resume')!, t('pause.resume'), st('resume'), { primary: true, accent: C.mint });
    if (this.canRestart) drawButton(ctx, this.rects.get('restart')!, t('pause.restart'), st('restart'));
    drawToggle(ctx, this.rects.get('music')!, t('pause.music'), this.s.settings.music > 0, st('music'), t('ui.on'), t('ui.off'));
    drawToggle(ctx, this.rects.get('sfx')!, t('pause.sfx'), this.s.settings.sfx > 0, st('sfx'), t('ui.on'), t('ui.off'));
    drawButton(ctx, this.rects.get('quit')!, t('pause.quit'), st('quit'), { accent: C.red });
    ctx.restore();
  }
}
