// The in-game permission prompt, styled like a coding agent's: "Claude wants to edit {file}", a mini diff, and
// "1. Yes  2. Yes, and don't ask again  3. No". 'answer' waits for the player with an optional shrinking timeout
// bar: Y or Enter = 1 (Yes), N = 3 (No), keys 1/2/3 pick directly, or tap a button. The prompt opens during play
// (the machine does not wait), so the arrows and the dash buttons keep moving the sock and never touch the prompt.
// 'dad-says-no' moves a cursor to "No" for you: "Dad said no."
import type { InputFrame, PermissionPromptSpec, Rect, Services } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';
import { easeOutBack, easeOutCubic } from '../engine/math';
import { C, FONT_MONO, dimInk, faintInk, highContrast, reducedMotion, syncTheme } from './theme';
import { applyFont, drawText, wrapText } from './text';
import { hitTest, roundRect } from './widgets';
import { drawGlyph } from './icons';
import { clearDigits, takeDigit } from './uiinput';

export type PromptResult = 'pending' | 'yes' | 'no' | 'timeout';

/** Split an action into the header and an optional subtitle ("Edit src/pizza.ts — add pizza" → edit header). */
export function promptHeader(action: string, t: Services['t']): { header: string; sub: string } {
  const edit = /^(?:edit|editar)\s+(\S+)\s*(?:[—–-]\s*)?(.*)$/i.exec(action.trim());
  if (edit) return { header: t('prompt.edit', { file: edit[1]! }), sub: edit[2] ?? '' };
  const run = /^(?:run|ejecutar)\s+(.+?)\??$/i.exec(action.trim());
  if (run) return { header: t('prompt.run', { cmd: run[1]! }), sub: '' };
  return { header: action, sub: '' };
}

const DAD_CLICK = 1.15;
const DAD_DONE = 2.05;

export class PermissionPrompt {
  t = 0;
  /** Highlighted option: 0 = Yes, 1 = Yes and don't ask again, 2 = No. */
  selected = 0;
  /** True when the player picked "Yes, and don't ask again". */
  dontAskAgain = false;
  private result: PromptResult = 'pending';
  private resultT = 0;
  private opened = false;
  private optionRects: Rect[] = [];
  /** The device answering: touch gets three big side-by-side buttons, keys and pads get the classic list. */
  device: InputFrame['device'];

  /** `spec` may be a function: it is resolved at every use, so the text follows a language switch mid-prompt. */
  constructor(private readonly specSrc: PermissionPromptSpec | (() => PermissionPromptSpec), private readonly s: Services) {
    this.device = s.touch.enabled ? 'touch' : 'keyboard';
  }

  get spec(): PermissionPromptSpec {
    return typeof this.specSrc === 'function' ? this.specSrc() : this.specSrc;
  }

  /** The answer buttons' tap targets in design px (valid after the first render). */
  get targets(): Rect[] {
    return this.optionRects.map((r) => ({ ...r }));
  }

  get done(): boolean {
    return this.result !== 'pending';
  }

  update(dt: number, input: InputFrame): PromptResult {
    if (!this.opened) {
      this.opened = true;
      clearDigits();
      this.s.audio.sfx('prompt');
      this.s.audio.duck(0.4, 0.6);
    }
    this.t += dt;
    if (input.anyPressed || input.tap) this.device = input.device;
    if (this.result !== 'pending') {
      this.resultT += dt;
      return this.result;
    }
    if (this.spec.mode === 'dad-says-no') {
      // the cursor glides down the options to "No"
      const p = Math.min(1, this.t / DAD_CLICK);
      this.selected = p < 0.45 ? 0 : p < 0.8 ? 1 : 2;
      if (this.t >= DAD_CLICK && this.resultT === 0 && !this.clicked) {
        this.clicked = true;
        this.s.audio.sfx('promptNo');
      }
      if (this.t >= DAD_DONE) return this.finish('no', false);
      return 'pending';
    }
    const digit = takeDigit();
    if (digit === 1) return this.pick(0);
    if (digit === 2) return this.pick(1);
    if (digit === 3) return this.pick(2);
    if (input.noPressed || input.backPressed) return this.pick(2);
    if (input.tap) {
      const i = hitTest(this.optionRects.map((rect) => ({ rect })), input.tap);
      if (i >= 0) return this.pick(i);
    }
    // Y, Enter and pad Y always mean option 1 (Yes), whatever is highlighted
    if (input.yesPressed) return this.pick(0);
    if (this.spec.timeout && this.t >= this.spec.timeout) return this.finish('timeout', false);
    return 'pending';
  }

  private clicked = false;

  private pick(i: number): PromptResult {
    this.selected = i;
    this.dontAskAgain = i === 1;
    return this.finish(i === 2 ? 'no' : 'yes', true);
  }

  private finish(r: PromptResult, sound: boolean): PromptResult {
    this.result = r;
    this.resultT = 0;
    if (sound) this.s.audio.sfx(r === 'yes' ? 'promptYes' : 'promptNo');
    return r;
  }

  render(ctx: CanvasRenderingContext2D): void {
    syncTheme(this.s.settings);
    const t = this.s.t.bind(this.s);
    const spec = this.spec;
    const { header, sub } = promptHeader(spec.action, t);
    const preview = spec.preview.slice(0, 4);
    const touch = this.device === 'touch';
    const fs = touch ? 22 : 20, lh = touch ? 30 : 28;
    const w = touch ? 980 : 720;
    const diffH = preview.length ? preview.length * lh + 20 : 0;
    const optionsH = touch ? 84 + 12 : 3 * 40;
    const h = 66 + (sub ? 30 : 0) + diffH + 44 + optionsH + 22 + (this.spec.timeout ? 10 : 0);
    const appear = reducedMotion() ? Math.min(1, this.t / 0.2) : easeOutBack(Math.min(1, this.t / 0.28));
    const leave = this.result !== 'pending' ? Math.min(1, this.resultT / 0.25) : 0;
    const x = (VIEW_W - w) / 2;
    const yTarget = VIEW_H - h - 26;
    const y = reducedMotion() ? yTarget : yTarget + (1 - appear) * 60 + leave * 40;
    ctx.save();
    ctx.globalAlpha = reducedMotion() ? Math.min(1, appear) * (1 - leave) : Math.min(1, this.t / 0.15) * (1 - leave);
    // box
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    roundRect(ctx, x + 4, y + 10, w, h, 14);
    ctx.fill();
    roundRect(ctx, x, y, w, h, 14);
    ctx.fillStyle = highContrast() ? '#000' : 'rgba(19, 17, 26, 0.97)';
    ctx.fill();
    ctx.lineWidth = highContrast() ? 3 : 2;
    ctx.strokeStyle = highContrast() ? '#fff' : C.orange;
    ctx.stroke();
    let yy = y + 20;
    ctx.font = `700 ${fs + 2}px ${FONT_MONO}`;
    ctx.fillStyle = C.orange;
    ctx.textBaseline = 'top';
    ctx.fillText('✻', x + 22, yy);
    drawText(ctx, header, x + 50, yy, { font: 'mono', size: fs + 2, weight: 700, baseline: 'top', maxWidth: w - 72 });
    yy += 36;
    if (sub) {
      drawText(ctx, sub, x + 50, yy, { font: 'mono', size: fs - 2, baseline: 'top', color: dimInk(), maxWidth: w - 72 });
      yy += 30;
    }
    if (preview.length) {
      const dr = { x: x + 22, y: yy + 4, w: w - 44, h: diffH - 6 };
      roundRect(ctx, dr.x, dr.y, dr.w, dr.h, 8);
      ctx.fillStyle = highContrast() ? '#0a0a0a' : 'rgba(255,255,255,0.03)';
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(255,255,255,0.12)';
      ctx.stroke();
      preview.forEach((line, i) => {
        const ly = dr.y + 10 + i * lh;
        const kind = line.startsWith('+') ? 'add' : line.startsWith('-') ? 'del' : 'ctx';
        if (kind !== 'ctx') {
          ctx.fillStyle = kind === 'add' ? C.greenBg : C.redBg;
          ctx.fillRect(dr.x + 1, ly - 2, dr.w - 2, lh);
        }
        drawText(ctx, String(12 + i).padStart(3, ' '), dr.x + 8, ly + 2, { font: 'mono', size: fs - 2, baseline: 'top', color: faintInk(), outline: false });
        drawText(ctx, line, dr.x + 64, ly + 2, {
          font: 'mono', size: fs - 2, baseline: 'top', maxWidth: dr.w - 76, outline: false,
          color: kind === 'add' ? C.green : kind === 'del' ? C.red : dimInk(),
        });
      });
      yy += diffH;
    }
    drawText(ctx, t('prompt.question'), x + 22, yy + 10, { font: 'mono', size: fs, baseline: 'top' });
    if (this.spec.mode === 'answer') this.drawKeysHint(ctx, x + w - 22, yy + 22, t);
    yy += 44;
    const labels = [t('prompt.yes'), t('prompt.always'), t('prompt.no')];
    const clickedNo = this.spec.mode === 'dad-says-no' && this.t >= DAD_CLICK;
    if (touch) {
      const bw = (w - 44 - 2 * 12) / 3;
      this.optionRects = labels.map((_, i) => ({ x: x + 22 + i * (bw + 12), y: yy, w: bw, h: 84 }));
      labels.forEach((label, i) => {
        const r = this.optionRects[i]!;
        const sel = i === this.selected;
        roundRect(ctx, r.x, r.y, r.w, r.h, 16);
        ctx.fillStyle = i === 2 ? (sel && clickedNo ? 'rgba(255, 93, 108, 0.35)' : 'rgba(255, 93, 108, 0.12)') : i === 0 ? 'rgba(126, 231, 135, 0.16)' : 'rgba(124, 196, 255, 0.12)';
        ctx.fill();
        ctx.lineWidth = sel ? 3 : 2;
        ctx.strokeStyle = sel ? (i === 2 ? C.red : C.blue) : highContrast() ? '#fff' : 'rgba(255,255,255,0.18)';
        ctx.stroke();
        applyFont(ctx, { size: 22, weight: 600 });
        const lines = wrapText(`${i + 1}. ${label}`, r.w - 24, (q) => ctx.measureText(q).width).slice(0, 2);
        lines.forEach((ln, k) => drawText(ctx, ln, r.x + r.w / 2, r.y + r.h / 2 + (k - (lines.length - 1) / 2) * 27 + 1, {
          size: 22, weight: 600, align: 'center', baseline: 'middle', color: i === 2 ? C.red : i === 0 ? C.green : C.ink,
        }));
      });
      yy += optionsH;
    } else {
      this.optionRects = labels.map((_, i) => ({ x: x + 14, y: yy + i * 40 - 4, w: w - 28, h: 38 }));
      labels.forEach((label, i) => {
        const r = this.optionRects[i]!;
        const sel = i === this.selected;
        if (sel) {
          roundRect(ctx, r.x, r.y, r.w, r.h, 6);
          ctx.fillStyle = clickedNo && i === 2 ? 'rgba(255, 93, 108, 0.25)' : highContrast() ? '#333' : 'rgba(124, 196, 255, 0.14)';
          ctx.fill();
          if (highContrast()) {
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#fff200';
            ctx.stroke();
          }
        }
        const color = sel ? (i === 2 ? C.red : C.blue) : C.ink;
        drawText(ctx, sel ? '❯' : ' ', r.x + 10, r.y + 7, { font: 'mono', size: fs, weight: 700, baseline: 'top', color });
        drawText(ctx, `${i + 1}. ${label}`, r.x + 36, r.y + 7, { font: 'mono', size: fs, weight: sel ? 700 : 400, baseline: 'top', color });
        if (i === 2 && this.spec.mode === 'answer') {
          const tag = this.device === 'gamepad' ? '(B)' : '(esc)';
          drawText(ctx, tag, r.x + r.w - 12, r.y + 8, { font: 'mono', size: 18, baseline: 'top', align: 'right', color: faintInk() });
        }
      });
      yy += optionsH;
    }
    // the timeout bar
    if (this.spec.timeout && this.spec.mode === 'answer') {
      const left = Math.max(0, 1 - this.t / this.spec.timeout);
      const bw = w - 44;
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      roundRect(ctx, x + 22, y + h - 18, bw, 6, 3);
      ctx.fill();
      ctx.fillStyle = left > 0.5 ? C.yellow : left > 0.25 ? C.orange : C.red;
      roundRect(ctx, x + 22, y + h - 18, Math.max(6, bw * left), 6, 3);
      ctx.fill();
    }
    // Dad's cursor and verdict
    if (this.spec.mode === 'dad-says-no') this.renderDad(ctx, x, y, w, h);
    ctx.restore();
  }

  /** "Y / N or 1 2 3" with key caps; pad face buttons on a gamepad; "Tap an answer" on touch. */
  private drawKeysHint(ctx: CanvasRenderingContext2D, right: number, cy: number, t: Services['t']): void {
    if (this.device === 'touch') {
      drawText(ctx, t('prompt.keysTouch'), right, cy, { size: 20, align: 'right', baseline: 'middle', color: faintInk() });
      return;
    }
    if (this.device === 'gamepad') {
      const g = 28;
      let x = right - 2 * (g + 60);
      drawGlyph(ctx, 'gamepad', 'Y', 'Y', x, cy, g);
      drawText(ctx, t('prompt.yes'), x + g + 6, cy, { size: 20, baseline: 'middle', color: faintInk() });
      x += g + 60;
      drawGlyph(ctx, 'gamepad', 'X', 'X', x, cy, g);
      drawText(ctx, t('prompt.no'), x + g + 6, cy, { size: 20, baseline: 'middle', color: faintInk() });
      return;
    }
    drawText(ctx, t('prompt.keys'), right, cy, { font: 'mono', size: 18, align: 'right', baseline: 'middle', color: faintInk() });
  }

  private renderDad(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
    const target = this.optionRects[2];
    if (!target) return;
    const from = { x: x + w + 80, y: y - 40 };
    const to = { x: target.x + Math.min(150, target.w / 2), y: target.y + Math.min(20, target.h / 2) };
    const p = easeOutCubic(Math.min(1, Math.max(0, (this.t - 0.25) / (DAD_CLICK - 0.3))));
    const cx = from.x + (to.x - from.x) * p;
    const cy = from.y + (to.y - from.y) * p + (reducedMotion() ? 0 : Math.sin(p * Math.PI) * -30);
    const clickT = this.t - DAD_CLICK;
    if (clickT >= 0 && clickT < 0.35 && !reducedMotion()) {
      ctx.strokeStyle = `rgba(255,255,255,${1 - clickT / 0.35})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, 8 + clickT * 60, 0, Math.PI * 2);
      ctx.stroke();
    }
    // arrow pointer
    ctx.save();
    ctx.translate(cx, cy);
    const sc = clickT >= 0 && clickT < 0.12 ? 0.85 : 1;
    ctx.scale(sc, sc);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, 26);
    ctx.lineTo(7, 20);
    ctx.lineTo(12, 31);
    ctx.lineTo(17, 29);
    ctx.lineTo(12, 18);
    ctx.lineTo(21, 18);
    ctx.closePath();
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#000';
    ctx.stroke();
    ctx.restore();
    // a name tag following the cursor
    const tag = this.s.t('prompt.dad');
    ctx.font = '600 16px Fredoka, system-ui, sans-serif';
    const tw = ctx.measureText(tag).width + 16;
    roundRect(ctx, cx + 18, cy + 28, tw, 24, 8);
    ctx.fillStyle = C.blue;
    ctx.fill();
    drawText(ctx, tag, cx + 18 + tw / 2, cy + 41, { size: 16, align: 'center', baseline: 'middle', color: C.outline, outline: false });
    if (this.t >= DAD_CLICK + 0.1) {
      const k = Math.min(1, (this.t - DAD_CLICK - 0.1) / 0.25);
      const s = reducedMotion() ? 1 : 1.6 - 0.6 * easeOutBack(k);
      ctx.save();
      ctx.translate(x + w / 2, y - 34);
      ctx.rotate(reducedMotion() ? 0 : -0.06);
      ctx.scale(s, s);
      ctx.globalAlpha *= k;
      drawText(ctx, this.s.t('prompt.dadSaidNo'), 0, 0, {
        size: 40, weight: 700, align: 'center', baseline: 'middle', color: C.red, outline: '#1a0d12', outlineWidth: 5,
      });
      ctx.restore();
    }
    void h;
  }
}
