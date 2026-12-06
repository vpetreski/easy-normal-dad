// A Claude Code-style terminal: typed prompts (with a 'typing' sound per key), streamed replies, a "✻ Thinking…"
// spinner, rounded plan boxes whose bullets can be struck through and replaced, and a blinking cursor.
// Script it with the chainable methods, then call update(dt) and render(ctx, rect).
import type { Rect, Services } from '../contracts';
import { C, FONT_MONO, dimInk, faintInk, highContrast, reducedMotion } from './theme';
import { wrapText } from './text';
import { roundRect } from './widgets';

export interface BoxItem {
  text: string;
  alpha: number;
  strike: number;
  repl?: string;
  replShown: number;
  /** Seconds since the item was added (highlight fades). */
  fresh: number;
  isNew?: boolean;
}

export type TermLine =
  | { kind: 'input'; text: string; shown: number; caption?: string }
  | { kind: 'out'; text: string; shown: number; color?: string }
  | { kind: 'spinner'; labels: string[]; t: number; done: boolean; doneLabel: string }
  | { kind: 'box'; title: string; items: BoxItem[]; alpha: number }
  | { kind: 'ask'; text: string; shown: number; answer: string; answerShown: number; color?: string }
  | { kind: 'gap' };

type Step = (dt: number, silent: boolean) => boolean;

/**
 * Script text: a string, or a function that returns it (e.g. `() => s.t('title.brief')`). Functions are resolved
 * again when the language changes, so a script built once re-renders in the new language, keeping its progress.
 */
export type Txt = string | (() => string);
const res = (x: Txt): string => (typeof x === 'function' ? x() : x);
/** Progress carried across a re-translation: fully shown stays fully shown, partly shown is clamped. */
const carry = (shown: number, oldLen: number, newLen: number): number => (shown >= oldLen ? newLen : Math.min(shown, newLen));

export const SPINNER_GLYPHS = ['·', '✢', '✳', '✶', '✻', '✽', '✻', '✶', '✳', '✢'];

export interface TerminalRenderOpts {
  title?: string;
  fontSize?: number;
  cursor?: boolean;
  /** Draws a status line at the bottom inside the window (plan mode indicator). */
  footer?: (ctx: CanvasRenderingContext2D, x: number, y: number, w: number) => void;
  chrome?: boolean;
}

export class Terminal {
  lines: TermLine[] = [];
  private steps: Step[] = [];
  private t = 0;
  /** Re-resolve every line's text (registered by lines built from functions). */
  private relabels: (() => void)[] = [];
  private lang: string | undefined;
  /** Characters per second for typed input and streamed output. */
  typeCps = 24;
  streamCps = 70;

  constructor(private readonly s: Services | null = null) {
    this.lang = s?.settings.lang;
  }

  /** Re-translate the script's lines when the language changed since the last call (update and render call it). */
  private syncLang(): void {
    const lang = this.s?.settings.lang;
    if (lang === this.lang) return;
    this.lang = lang;
    for (const f of this.relabels) f();
  }

  /** Register `f` to re-resolve a line when any of its sources is a function. */
  private relabel(srcs: (Txt | undefined)[], f: () => void): void {
    if (srcs.some((x) => typeof x === 'function')) this.relabels.push(f);
  }

  get idle(): boolean {
    return this.steps.length === 0;
  }

  /** Seconds the terminal has been running (cursor blink, spinner). */
  get time(): number {
    return this.t;
  }

  private sfxType(silent: boolean, ch: string): void {
    if (silent || !this.s || ch === ' ') return;
    this.s.audio.sfx('typing', { volume: 0.45, pitch: 0.9 + Math.random() * 0.25 });
  }

  /** A typed user prompt "> text" (one keystroke sound per character). */
  type(text: Txt, caption?: Txt): this {
    const line: Extract<TermLine, { kind: 'input' }> = { kind: 'input', text: res(text), shown: 0, caption: caption === undefined ? undefined : res(caption) };
    this.relabel([text, caption], () => {
      const t = res(text);
      line.shown = carry(line.shown, line.text.length, t.length);
      line.text = t;
      if (caption !== undefined) line.caption = res(caption);
    });
    let started = false, acc = 0;
    this.steps.push((dt, silent) => {
      if (!started) {
        this.lines.push(line);
        started = true;
      }
      acc += dt * this.typeCps;
      while (acc >= 1 && line.shown < line.text.length) {
        acc -= 1;
        this.sfxType(silent, line.text[line.shown]!);
        line.shown++;
      }
      return line.shown >= line.text.length;
    });
    return this.wait(0.25);
  }

  /** Claude's reply, streamed in quickly with a "●" bullet. */
  say(text: Txt, color?: string): this {
    const line: Extract<TermLine, { kind: 'out' }> = { kind: 'out', text: res(text), shown: 0, color };
    this.relabel([text], () => {
      const t = res(text);
      line.shown = carry(line.shown, line.text.length, t.length);
      line.text = t;
    });
    let started = false, acc = 0;
    this.steps.push((dt) => {
      if (!started) {
        this.lines.push(line);
        started = true;
      }
      acc += dt * this.streamCps;
      const n = Math.floor(acc);
      acc -= n;
      line.shown = Math.min(line.text.length, line.shown + n);
      return line.shown >= line.text.length;
    });
    return this;
  }

  /** "✻ Thinking…" for `seconds`, cycling labels; then it collapses to "✻ {doneLabel}" (or vanishes if !keep). */
  think(seconds: number, labels: Txt[], doneLabel: Txt, keep = true): this {
    const line: Extract<TermLine, { kind: 'spinner' }> = { kind: 'spinner', labels: labels.map(res), t: 0, done: false, doneLabel: res(doneLabel) };
    this.relabel([...labels, doneLabel], () => {
      line.labels = labels.map(res);
      line.doneLabel = res(doneLabel);
    });
    let started = false;
    this.steps.push((dt) => {
      if (!started) {
        this.lines.push(line);
        started = true;
      }
      line.t += dt;
      if (line.t >= seconds) {
        line.done = true;
        if (!keep) this.lines = this.lines.filter((l) => l !== line);
        return true;
      }
      return false;
    });
    return this;
  }

  /** Start a rounded plan box. */
  box(title: Txt): this {
    const line: Extract<TermLine, { kind: 'box' }> = { kind: 'box', title: res(title), items: [], alpha: 0 };
    this.relabel([title], () => { line.title = res(title); });
    let started = false;
    this.steps.push((dt) => {
      if (!started) {
        this.lines.push(line);
        started = true;
      }
      line.alpha = Math.min(1, line.alpha + dt * 4);
      return line.alpha >= 1;
    });
    return this;
  }

  private lastBox(): Extract<TermLine, { kind: 'box' }> | undefined {
    for (let i = this.lines.length - 1; i >= 0; i--) {
      const l = this.lines[i]!;
      if (l.kind === 'box') return l;
    }
    return undefined;
  }

  /** Add a bullet to the last box (fades in). `isNew` highlights it like a fresh diff line. */
  item(text: Txt, isNew = false, pause = 0.35): this {
    let it: BoxItem | null = null;
    this.relabel([text], () => { if (it) it.text = res(text); });
    this.steps.push((dt, silent) => {
      if (!it) {
        it = { text: res(text), alpha: 0, strike: 0, replShown: 0, fresh: 0, isNew };
        this.lastBox()?.items.push(it);
        if (!silent && this.s) this.s.audio.sfx('uiMove', { volume: 0.35, pitch: isNew ? 1.3 : 1.1 });
      }
      it.alpha = Math.min(1, it.alpha + dt * 5);
      return it.alpha >= 1;
    });
    return this.wait(pause);
  }

  /** Strike through bullet `index` of the last box and type `repl` after it. */
  strike(index: number, repl: Txt): this {
    let acc = 0;
    let target: BoxItem | null = null;
    this.relabel([repl], () => {
      if (!target || target.repl === undefined) return;
      const r = res(repl);
      target.replShown = carry(target.replShown, target.repl.length, r.length);
      target.repl = r;
    });
    this.steps.push((dt, silent) => {
      const it = this.lastBox()?.items[index];
      if (!it) return true;
      target = it;
      if (it.strike < 1) {
        it.strike = Math.min(1, it.strike + dt * 2.2);
        return false;
      }
      if (it.repl === undefined) it.repl = res(repl);
      const r = it.repl;
      acc += dt * this.typeCps * 1.3;
      while (acc >= 1 && it.replShown < r.length) {
        acc -= 1;
        this.sfxType(silent, r[it.replShown]!);
        it.replShown++;
      }
      return it.replShown >= r.length;
    });
    return this.wait(0.4);
  }

  /** A question line ("Approve plan? (y/n)"); the answer is filled in later with answer(). */
  ask(text: Txt, color?: string): this {
    const line: Extract<TermLine, { kind: 'ask' }> = { kind: 'ask', text: res(text), shown: 0, answer: '', answerShown: 0, color };
    this.relabel([text], () => {
      const t = res(text);
      line.shown = carry(line.shown, line.text.length, t.length);
      line.text = t;
    });
    let started = false;
    this.steps.push((dt) => {
      if (!started) {
        this.lines.push(line);
        started = true;
      }
      line.shown = Math.min(line.text.length, line.shown + dt * this.streamCps);
      return line.shown >= line.text.length;
    });
    return this;
  }

  /** Type an answer after the last ask line. */
  answer(text: string): this {
    this.steps.push((_dt, silent) => {
      for (let i = this.lines.length - 1; i >= 0; i--) {
        const l = this.lines[i]!;
        if (l.kind === 'ask') {
          l.answer = text;
          l.answerShown = text.length;
          this.sfxType(silent, text[0] ?? ' ');
          break;
        }
      }
      return true;
    });
    return this;
  }

  gap(): this {
    this.steps.push(() => {
      this.lines.push({ kind: 'gap' });
      return true;
    });
    return this;
  }

  wait(seconds: number): this {
    let t = 0;
    this.steps.push((dt) => (t += dt) >= seconds);
    return this;
  }

  call(fn: () => void): this {
    this.steps.push(() => {
      fn();
      return true;
    });
    return this;
  }

  /** Run every queued step to completion at once, silently (skip). */
  finish(): void {
    let guard = 0;
    while (this.steps.length && guard++ < 100000) this.advance(0.1, true);
    for (const l of this.lines) if (l.kind === 'box') for (const it of l.items) it.fresh = 10;
  }

  update(dt: number): void {
    this.syncLang();
    this.t += dt;
    for (const l of this.lines) if (l.kind === 'box') for (const it of l.items) it.fresh += dt;
    this.advance(dt, false);
  }

  private advance(dt: number, silent: boolean): void {
    // several instant steps may complete in one frame
    let budget = 20;
    while (this.steps.length && budget-- > 0) {
      const done = this.steps[0]!(dt, silent);
      if (!done) break;
      this.steps.shift();
      dt = 0;
    }
  }

  // ─────────────────────────────────────── rendering

  render(ctx: CanvasRenderingContext2D, r: Rect, o: TerminalRenderOpts = {}): void {
    this.syncLang();
    const fs = o.fontSize ?? 20;
    const lh = Math.round(fs * 1.5);
    ctx.save();
    // window chrome
    const bar = o.chrome === false ? 0 : 36;
    if (o.chrome !== false) {
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      roundRect(ctx, r.x + 4, r.y + 10, r.w, r.h, 16);
      ctx.fill();
      roundRect(ctx, r.x, r.y, r.w, r.h, 16);
      ctx.fillStyle = highContrast() ? '#000' : C.term;
      ctx.fill();
      ctx.lineWidth = highContrast() ? 3 : 1.5;
      ctx.strokeStyle = highContrast() ? '#fff' : 'rgba(255,255,255,0.12)';
      ctx.stroke();
      ctx.save();
      roundRect(ctx, r.x, r.y, r.w, r.h, 16);
      ctx.clip();
      ctx.fillStyle = highContrast() ? '#111' : C.termBar;
      ctx.fillRect(r.x, r.y, r.w, bar);
      ctx.restore();
      ['#ff5f57', '#febc2e', '#28c840'].forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(r.x + 22 + i * 22, r.y + bar / 2, 7, 0, Math.PI * 2);
        ctx.fill();
      });
      if (o.title) {
        ctx.font = `400 16px ${FONT_MONO}`;
        ctx.fillStyle = faintInk();
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(o.title, r.x + r.w / 2, r.y + bar / 2 + 1);
      }
    }
    const padX = 28;
    const footerH = o.footer ? lh + 14 : 0;
    const inner: Rect = { x: r.x + padX, y: r.y + bar + 18, w: r.w - padX * 2, h: r.h - bar - 30 - footerH };
    ctx.font = `400 ${fs}px ${FONT_MONO}`;
    const cw = ctx.measureText('M').width;
    const measure = (s: string) => s.length * cw;
    const cols = Math.max(10, Math.floor(inner.w / cw));
    // lay out
    const blocks = this.lines.map((l) => this.layout(l, cols, measure, inner.w, lh, cw));
    const total = blocks.reduce((a, b) => a + b.h, 0);
    let y = inner.y - Math.max(0, total - inner.h);
    ctx.save();
    ctx.beginPath();
    ctx.rect(r.x, inner.y - 6, r.w, inner.h + 12);
    ctx.clip();
    let cursorAt: { x: number; y: number } | null = null;
    this.lines.forEach((l, i) => {
      const b = blocks[i]!;
      const c = this.drawLine(ctx, l, b, inner.x, y, inner.w, fs, lh, cw);
      if (c) cursorAt = c;
      y += b.h;
    });
    if (o.cursor && cursorAt) {
      const blink = reducedMotion() ? 1 : Math.floor(this.t * 2.2) % 2 === 0 ? 1 : 0;
      if (blink) {
        const p = cursorAt as { x: number; y: number };
        ctx.fillStyle = C.ink;
        ctx.globalAlpha = 0.85;
        ctx.fillRect(p.x + 2, p.y - fs * 0.82, cw * 0.9, fs * 1.05);
        ctx.globalAlpha = 1;
      }
    }
    ctx.restore();
    if (o.footer) {
      const fy = r.y + r.h - footerH + 4;
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(r.x + 16, fy - 4);
      ctx.lineTo(r.x + r.w - 16, fy - 4);
      ctx.stroke();
      o.footer(ctx, inner.x, fy + lh / 2 + 2, inner.w);
    }
    ctx.restore();
  }

  private layout(l: TermLine, cols: number, measure: (s: string) => number, w: number, lh: number, cw: number): { h: number; rows: string[] } {
    const indentW = 2 * cw;
    switch (l.kind) {
      case 'input': {
        const rows = wrapText(l.text, w - indentW, measure);
        return { h: rows.length * lh + 10 + (l.caption ? lh * 0.9 : 0), rows };
      }
      case 'out': {
        const rows = wrapText(l.text, w - indentW, measure);
        return { h: rows.length * lh + 6, rows };
      }
      case 'ask': {
        const rows = wrapText(l.text, w - indentW, measure);
        return { h: rows.length * lh + 6, rows };
      }
      case 'spinner':
        return { h: lh + 6, rows: [] };
      case 'box': {
        const rows: string[] = [];
        let h = lh * 1.5 + 18;
        for (const it of l.items) {
          const full = it.repl ? `${it.text}  ${it.repl}` : it.text;
          const n = Math.max(1, wrapText(full, w - 7 * cw, measure).length);
          h += n * lh;
        }
        void cols;
        return { h: h + 14, rows };
      }
      case 'gap':
        return { h: lh * 0.5, rows: [] };
    }
  }

  private drawLine(
    ctx: CanvasRenderingContext2D, l: TermLine, b: { h: number; rows: string[] }, x: number, y: number, w: number,
    fs: number, lh: number, cw: number,
  ): { x: number; y: number } | null {
    const font = (weight: number) => `${weight} ${fs}px ${FONT_MONO}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const base = (row: number) => y + fs + row * lh;
    switch (l.kind) {
      case 'input': {
        // a subtle band behind the user's message, as in the real thing
        ctx.fillStyle = highContrast() ? '#1d1d1d' : 'rgba(255,255,255,0.05)';
        roundRect(ctx, x - 12, y - 4, w + 24, b.rows.length * lh + 8 + (l.caption ? lh * 0.9 : 0), 8);
        ctx.fill();
        ctx.font = font(700);
        ctx.fillStyle = C.pink;
        ctx.fillText('>', x, base(0));
        ctx.font = font(400);
        ctx.fillStyle = C.ink;
        let left = Math.floor(l.shown);
        let cur: { x: number; y: number } | null = null;
        b.rows.forEach((row, i) => {
          const part = row.slice(0, Math.max(0, left));
          ctx.fillText(part, x + 2 * cw, base(i));
          if (left >= 0 && left <= row.length) cur = { x: x + 2 * cw + part.length * cw, y: base(i) };
          left -= row.length + 1;
        });
        if (l.caption && l.shown >= l.text.length) {
          ctx.font = `italic 400 ${Math.max(16, fs - 3)}px ${FONT_MONO}`;
          ctx.fillStyle = faintInk();
          ctx.textAlign = 'right';
          ctx.fillText(`— ${l.caption}`, x + w, base(b.rows.length) - lh * 0.15);
          ctx.textAlign = 'left';
        }
        return l.shown < l.text.length ? cur : null;
      }
      case 'out': {
        ctx.font = font(400);
        ctx.fillStyle = C.ink;
        ctx.fillText('●', x, base(0));
        ctx.fillStyle = l.color ?? C.ink;
        let left = Math.floor(l.shown);
        b.rows.forEach((row, i) => {
          ctx.fillText(row.slice(0, Math.max(0, left)), x + 2 * cw, base(i));
          left -= row.length + 1;
        });
        return null;
      }
      case 'ask': {
        ctx.font = font(700);
        ctx.fillStyle = l.color ?? C.yellow;
        let left = Math.floor(l.shown);
        let end = { x: x + 2 * cw, y: base(0) };
        ctx.fillText('?', x, base(0));
        b.rows.forEach((row, i) => {
          const part = row.slice(0, Math.max(0, left));
          ctx.fillText(part, x + 2 * cw, base(i));
          if (part.length) end = { x: x + 2 * cw + part.length * cw, y: base(i) };
          left -= row.length + 1;
        });
        if (l.answer) {
          ctx.fillStyle = C.ink;
          ctx.fillText(` ${l.answer.slice(0, l.answerShown)}`, end.x, end.y);
          return { x: end.x + (l.answerShown + 1) * cw, y: end.y };
        }
        return { x: end.x + cw, y: end.y };
      }
      case 'spinner': {
        if (l.done) {
          ctx.font = font(400);
          ctx.fillStyle = faintInk();
          ctx.fillText(`✻ ${l.doneLabel}`, x, base(0));
          return null;
        }
        const g = SPINNER_GLYPHS[Math.floor(l.t * 9) % SPINNER_GLYPHS.length]!;
        const label = l.labels[Math.floor(l.t / 1.2) % Math.max(1, l.labels.length)] ?? '';
        ctx.font = font(700);
        ctx.fillStyle = C.orange;
        ctx.fillText(g, x, base(0));
        ctx.fillText(label, x + 2 * cw, base(0));
        ctx.font = font(400);
        ctx.fillStyle = faintInk();
        ctx.fillText(`(${Math.floor(l.t)}s · esc to interrupt)`, x + (3 + label.length) * cw, base(0));
        return null;
      }
      case 'box': {
        ctx.save();
        ctx.globalAlpha *= l.alpha;
        const bh = b.h - 14;
        roundRect(ctx, x - 4, y + 4, w + 8, bh, 12);
        ctx.lineWidth = highContrast() ? 3 : 2;
        ctx.strokeStyle = highContrast() ? '#fff' : 'rgba(224, 138, 95, 0.75)';
        ctx.stroke();
        ctx.font = font(700);
        ctx.fillStyle = C.orange;
        ctx.fillText(l.title, x + 16, y + 4 + lh);
        let yy = y + 4 + lh * 1.5 + 14;
        const measure = (s: string) => s.length * cw;
        for (const it of l.items) {
          ctx.save();
          ctx.globalAlpha *= it.alpha;
          const full = it.repl ? `${it.text}  ${it.repl.slice(0, it.replShown)}` : it.text;
          const rows = wrapText(it.repl ? `${it.text}  ${it.repl}` : it.text, w - 7 * cw, measure);
          if (it.isNew && it.fresh < 3.5) {
            ctx.fillStyle = it.fresh < 0.5 || reducedMotion() ? C.greenBg : `rgba(46,160,67,${0.22 * Math.max(0, 1 - (it.fresh - 0.5) / 3)})`;
            ctx.fillRect(x + 4, yy - 2, w - 8, rows.length * lh + 2);
          }
          ctx.font = font(700);
          ctx.fillStyle = it.isNew ? C.green : dimInk();
          ctx.fillText(it.isNew ? '+' : '•', x + 22, yy + fs);
          ctx.font = font(400);
          let left = full.length;
          rows.forEach((row, i) => {
            const by = yy + fs + i * lh;
            const visible = row.slice(0, Math.max(0, left));
            left -= row.length + 1;
            // the struck part is the original text; the replacement follows in green
            const origLen = it.text.length;
            const start = rows.slice(0, i).reduce((a, r) => a + r.length + 1, 0);
            const origInRow = Math.max(0, Math.min(visible.length, origLen - start));
            const orig = visible.slice(0, origInRow);
            const rest = visible.slice(origInRow);
            ctx.fillStyle = it.strike > 0 ? faintInk() : it.isNew ? C.green : C.ink;
            ctx.fillText(orig, x + 5 * cw, by);
            if (it.strike > 0 && orig.length) {
              ctx.strokeStyle = C.red;
              ctx.lineWidth = 2.5;
              ctx.beginPath();
              ctx.moveTo(x + 5 * cw - 2, by - fs * 0.32);
              ctx.lineTo(x + 5 * cw - 2 + (orig.length * cw + 4) * it.strike, by - fs * 0.32);
              ctx.stroke();
            }
            if (rest) {
              ctx.fillStyle = C.green;
              ctx.fillText(rest, x + 5 * cw + orig.length * cw, by);
            }
          });
          yy += rows.length * lh;
          ctx.restore();
        }
        ctx.restore();
        return null;
      }
      case 'gap':
        return null;
    }
  }
}
