// Widgets: rounded panels, buttons, cards, toggles, sliders, choices, the focus ring and the focus navigator
// that makes every screen work with mouse, touch, keyboard and gamepad.
import type { InputFrame, Rect, Services, Vec2 } from '../contracts';
import {
  C, borderWidth, dimInk, highContrast, panelBorder, panelFill, reducedMotion,
} from './theme';
import { drawText } from './text';
import { mouse, pointer } from './uiinput';

export function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const rr = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

export const inRect = (p: Vec2, r: Rect): boolean => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h;
export const center = (r: Rect): Vec2 => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });
export const inflate = (r: Rect, d: number): Rect => ({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d });

/** Smallest tap target, in design px: an iPhone in landscape shows the view at about 0.49, so 92 ≈ 45 CSS px. */
export const MIN_TAP = 92;

/** The rect grown (centred) to at least MIN_TAP in both directions: what a finger can hit. */
export function hitRect(r: Rect, min = MIN_TAP): Rect {
  const w = Math.max(r.w, min), h = Math.max(r.h, min);
  return { x: r.x - (w - r.w) / 2, y: r.y - (h - r.h) / 2, w, h };
}

/** Index of the item whose tap target contains p (nearest centre wins where targets overlap), or -1. */
export function hitTest(items: { rect: Rect; disabled?: boolean }[], p: Vec2): number {
  let best = -1, bestD = Infinity;
  items.forEach((it, i) => {
    if (it.disabled || !inRect(p, hitRect(it.rect))) return;
    const c = center(it.rect);
    const d = inRect(p, it.rect) ? -1 : Math.hypot(p.x - c.x, p.y - c.y);
    if (d < bestD) {
      bestD = d;
      best = i;
    }
  });
  return best;
}

/** Lay out `n` items of width `w` with `gap` between them, centred in [x, x+total]. Returns each item's x. */
export function layoutRow(n: number, w: number, gap: number, x: number, total: number): number[] {
  const used = n * w + Math.max(0, n - 1) * gap;
  const start = x + (total - used) / 2;
  return Array.from({ length: n }, (_, i) => start + i * (w + gap));
}

/** Lay out a grid of `n` cells, `cols` per row, centred in `area`. */
export function layoutGrid(n: number, cols: number, cellW: number, cellH: number, gap: number, area: Rect): Rect[] {
  const rows = Math.ceil(n / cols);
  const totalH = rows * cellH + (rows - 1) * gap;
  const y0 = area.y + (area.h - totalH) / 2;
  const out: Rect[] = [];
  for (let i = 0; i < n; i++) {
    const r = Math.floor(i / cols);
    const inRow = Math.min(cols, n - r * cols);
    const xs = layoutRow(inRow, cellW, gap, area.x, area.w);
    out.push({ x: xs[i - r * cols]!, y: y0 + r * (cellH + gap), w: cellW, h: cellH });
  }
  return out;
}

export interface PanelOpts {
  radius?: number;
  fill?: string;
  border?: string;
  borderWidth?: number;
  shadow?: boolean;
}

export function drawPanel(ctx: CanvasRenderingContext2D, r: Rect, o: PanelOpts = {}): void {
  ctx.save();
  const rad = o.radius ?? 18;
  if (o.shadow !== false) {
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    roundRect(ctx, r.x + 2, r.y + 6, r.w, r.h, rad);
    ctx.fill();
  }
  roundRect(ctx, r.x, r.y, r.w, r.h, rad);
  ctx.fillStyle = o.fill ?? panelFill();
  ctx.fill();
  ctx.lineWidth = o.borderWidth ?? borderWidth();
  ctx.strokeStyle = o.border ?? panelBorder();
  ctx.stroke();
  ctx.restore();
}

/** The focus ring: a warm yellow outline that breathes (static with reduced motion; thick black+white in HC). */
export function drawFocusRing(ctx: CanvasRenderingContext2D, r: Rect, t: number, radius = 18): void {
  ctx.save();
  const pulse = reducedMotion() ? 0 : (Math.sin(t * 5) + 1) / 2;
  const pad = 5 + pulse * 2;
  if (highContrast()) {
    ctx.lineWidth = 7;
    ctx.strokeStyle = '#000';
    roundRect(ctx, r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2, radius + pad);
    ctx.stroke();
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#fff200';
    ctx.stroke();
  } else {
    ctx.shadowColor = 'rgba(255, 211, 77, 0.7)';
    ctx.shadowBlur = 14 + pulse * 8;
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = C.focus;
    roundRect(ctx, r.x - pad, r.y - pad, r.w + pad * 2, r.h + pad * 2, radius + pad);
    ctx.stroke();
  }
  ctx.restore();
}

export interface WidgetState {
  focused: boolean;
  t: number;
  pressed?: number; // 0..1 press flash
  disabled?: boolean;
}

export interface ButtonStyle {
  accent?: string;
  size?: number;
  icon?: (ctx: CanvasRenderingContext2D, x: number, y: number, size: number) => void;
  primary?: boolean;
}

export function drawButton(ctx: CanvasRenderingContext2D, r: Rect, label: string, st: WidgetState, style: ButtonStyle = {}): void {
  ctx.save();
  const accent = style.accent ?? C.pink;
  const lift = st.focused && !reducedMotion() ? -2 : 0;
  const press = st.pressed ?? 0;
  const rr = { x: r.x, y: r.y + lift + press * 3, w: r.w, h: r.h };
  ctx.globalAlpha *= st.disabled ? 0.45 : 1;
  // shadow lip
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  roundRect(ctx, r.x, r.y + 5, r.w, r.h, r.h / 2.6);
  ctx.fill();
  roundRect(ctx, rr.x, rr.y, rr.w, rr.h, r.h / 2.6);
  if (style.primary || st.focused) {
    const g = ctx.createLinearGradient(0, rr.y, 0, rr.y + rr.h);
    g.addColorStop(0, style.primary ? accent : '#3a3050');
    g.addColorStop(1, style.primary ? shade(accent, -0.18) : '#2b2340');
    ctx.fillStyle = highContrast() ? (style.primary ? accent : '#000') : g;
  } else ctx.fillStyle = highContrast() ? '#000' : 'rgba(43, 35, 64, 0.92)';
  ctx.fill();
  ctx.lineWidth = highContrast() ? 3 : 2;
  ctx.strokeStyle = st.focused ? accent : highContrast() ? '#fff' : 'rgba(255,244,230,0.18)';
  ctx.stroke();
  const size = style.size ?? 26;
  const textColor = style.primary ? C.outline : C.ink;
  let tx = rr.x + rr.w / 2;
  if (style.icon) {
    const iw = size * 1.2;
    ctx.font = `600 ${size}px Fredoka, system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    const total = iw + 10 + tw;
    const x0 = rr.x + (rr.w - total) / 2;
    style.icon(ctx, x0 + iw / 2, rr.y + rr.h / 2, iw);
    tx = x0 + iw + 10 + tw / 2;
  }
  drawText(ctx, label, tx, rr.y + rr.h / 2 + 1, {
    size, weight: 600, color: textColor, align: 'center', baseline: 'middle', maxWidth: rr.w - 20,
  });
  ctx.restore();
  if (st.focused) drawFocusRing(ctx, rr, st.t, r.h / 2.6);
}

export function drawToggle(ctx: CanvasRenderingContext2D, r: Rect, label: string, on: boolean, st: WidgetState, onText = 'On', offText = 'Off'): void {
  rowBack(ctx, r, st);
  drawText(ctx, label, r.x + 22, r.y + r.h / 2 + 1, { size: 24, baseline: 'middle', color: C.ink });
  const sw = 76, sh = 40;
  const sx = r.x + r.w - sw - 20, sy = r.y + (r.h - sh) / 2;
  ctx.save();
  roundRect(ctx, sx, sy, sw, sh, sh / 2);
  ctx.fillStyle = on ? C.mint : highContrast() ? '#333' : '#4a4060';
  ctx.fill();
  if (highContrast()) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
  }
  ctx.fillStyle = '#fff';
  ctx.beginPath();
  ctx.arc(on ? sx + sw - sh / 2 : sx + sh / 2, sy + sh / 2, sh / 2 - 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  drawText(ctx, on ? onText : offText, sx - 14, r.y + r.h / 2 + 1, {
    size: 22, baseline: 'middle', align: 'right', color: on ? C.mint : dimInk(),
  });
  if (st.focused) drawFocusRing(ctx, r, st.t, 14);
}

export function sliderTrack(r: Rect): Rect {
  return { x: r.x + r.w * 0.42, y: r.y + r.h / 2 - 6, w: r.w * 0.58 - 100, h: 12 };
}

/** The slider value (0..1, in 5 % steps) under x. */
export function sliderValueAt(r: Rect, x: number): number {
  const tr = sliderTrack(r);
  return Math.round(Math.max(0, Math.min(1, (x - tr.x) / tr.w)) * 20) / 20;
}

export function drawSlider(ctx: CanvasRenderingContext2D, r: Rect, label: string, value: number, st: WidgetState): void {
  rowBack(ctx, r, st);
  drawText(ctx, label, r.x + 22, r.y + r.h / 2 + 1, { size: 24, baseline: 'middle' });
  const tr = sliderTrack(r);
  ctx.save();
  roundRect(ctx, tr.x, tr.y, tr.w, tr.h, 5);
  ctx.fillStyle = highContrast() ? '#333' : '#4a4060';
  ctx.fill();
  roundRect(ctx, tr.x, tr.y, Math.max(10, tr.w * value), tr.h, 5);
  ctx.fillStyle = C.pink;
  ctx.fill();
  const kx = tr.x + tr.w * value;
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = highContrast() ? '#000' : C.pinkDeep;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(kx, tr.y + tr.h / 2, 17, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  drawText(ctx, `${Math.round(value * 100)}%`, r.x + r.w - 20, r.y + r.h / 2 + 1, {
    size: 22, align: 'right', baseline: 'middle', color: dimInk(), font: 'mono',
  });
  if (st.focused) {
    drawText(ctx, '‹', tr.x - 16, r.y + r.h / 2, { size: 26, align: 'center', baseline: 'middle', color: C.yellow });
    drawText(ctx, '›', tr.x + tr.w + 16, r.y + r.h / 2, { size: 26, align: 'center', baseline: 'middle', color: C.yellow });
    drawFocusRing(ctx, r, st.t, 14);
  }
}

/** Segmented choice ("English | Español"). Returns nothing; hit-testing uses choiceRects. */
export function choiceRects(r: Rect, n: number): Rect[] {
  const w = 150, gap = 10, total = n * w + (n - 1) * gap;
  const x0 = r.x + r.w - 16 - total;
  return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (w + gap), y: r.y + 6, w, h: r.h - 12 }));
}

export function drawChoice(ctx: CanvasRenderingContext2D, r: Rect, label: string, options: string[], index: number, st: WidgetState): void {
  rowBack(ctx, r, st);
  drawText(ctx, label, r.x + 22, r.y + r.h / 2 + 1, { size: 24, baseline: 'middle' });
  choiceRects(r, options.length).forEach((cr, i) => {
    ctx.save();
    roundRect(ctx, cr.x, cr.y, cr.w, cr.h, cr.h / 2);
    ctx.fillStyle = i === index ? C.pink : highContrast() ? '#000' : 'rgba(255,255,255,0.06)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = i === index ? C.pinkHi : highContrast() ? '#fff' : 'rgba(255,255,255,0.14)';
    ctx.stroke();
    ctx.restore();
    drawText(ctx, options[i]!, cr.x + cr.w / 2, cr.y + cr.h / 2 + 1, {
      size: 22, align: 'center', baseline: 'middle', color: i === index ? C.outline : C.ink, weight: 600,
    });
  });
  if (st.focused) drawFocusRing(ctx, r, st.t, 14);
}

function rowBack(ctx: CanvasRenderingContext2D, r: Rect, st: WidgetState): void {
  ctx.save();
  roundRect(ctx, r.x, r.y, r.w, r.h, 14);
  ctx.fillStyle = st.focused ? (highContrast() ? '#1a1a1a' : 'rgba(255,255,255,0.08)') : highContrast() ? '#000' : 'rgba(255,255,255,0.03)';
  ctx.fill();
  if (highContrast()) {
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#888';
    ctx.stroke();
  }
  ctx.restore();
}

/** Lighten (amt > 0) or darken (amt < 0) a #rrggbb colour. */
export function shade(hex: string, amt: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  const f = (c: number) => Math.round(Math.max(0, Math.min(255, amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return `#${((r << 16) | (g << 8) | b).toString(16).padStart(6, '0')}`;
}

// ───────────────────────────────────────────── focus navigation

export type WidgetKind = 'button' | 'card' | 'toggle' | 'slider' | 'choice';

export interface Focusable {
  id: string;
  rect: Rect;
  kind: WidgetKind;
  disabled?: boolean;
  /** Number of options of a 'choice'. */
  options?: number;
}

export type NavEvent =
  | { type: 'activate'; id: string }
  | { type: 'adjust'; id: string; dir: -1 | 1 }
  | { type: 'set'; id: string; value: number; index?: number }
  | { type: 'back' };

/**
 * Index of the nearest item in a direction from `from` (spatial navigation), or `from` if none.
 * Primary distance along the direction plus a penalty for sideways offset.
 */
export function nextInDirection(items: Focusable[], from: number, dir: 'up' | 'down' | 'left' | 'right'): number {
  const a = items[from];
  if (!a) return items.findIndex((i) => !i.disabled);
  const ac = center(a.rect);
  let best = from, bestScore = Infinity;
  items.forEach((b, i) => {
    if (i === from || b.disabled) return;
    const bc = center(b.rect);
    const dx = bc.x - ac.x, dy = bc.y - ac.y;
    let primary: number, side: number;
    if (dir === 'up') { primary = -dy; side = Math.abs(dx); }
    else if (dir === 'down') { primary = dy; side = Math.abs(dx); }
    else if (dir === 'left') { primary = -dx; side = Math.abs(dy); }
    else { primary = dx; side = Math.abs(dy); }
    if (primary <= 4) return;
    const score = primary + side * 2;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/** Keeps one focused item and turns an InputFrame into NavEvents, with the matching ui sounds. */
export class FocusNav {
  items: Focusable[] = [];
  index = 0;
  /** Seconds since the focus last moved (for little pop animations). */
  since = 0;
  private lastMouse = -1;
  private drag: string | null = null;
  private dragSerial = -1;
  private pressT = 0;
  private pressedId = '';

  constructor(private readonly s: Services | null) {}

  set(items: Focusable[], focusId?: string): void {
    const keep = focusId ?? this.items[this.index]?.id;
    this.items = items;
    const i = keep ? items.findIndex((x) => x.id === keep) : -1;
    this.index = i >= 0 ? i : Math.max(0, items.findIndex((x) => !x.disabled));
  }

  get current(): Focusable | undefined {
    return this.items[this.index];
  }

  focus(id: string, sound = false): void {
    const i = this.items.findIndex((x) => x.id === id);
    if (i >= 0 && i !== this.index) {
      this.index = i;
      this.since = 0;
      if (sound) this.sfx('uiMove');
    }
  }

  isFocused(id: string): boolean {
    return this.current?.id === id;
  }

  /** 0..1 press flash for the item activated most recently. */
  pressed(id: string): number {
    return id === this.pressedId ? Math.max(0, 1 - this.pressT / 0.15) : 0;
  }

  private sfx(id: 'uiMove' | 'uiSelect' | 'uiBack'): void {
    this.s?.audio.sfx(id, { pitch: 0.95 + Math.random() * 0.1 });
  }

  update(dt: number, input: InputFrame): NavEvent | null {
    this.since += dt;
    this.pressT += dt;
    // hover follows the mouse only when it actually moved
    const m = mouse();
    if (m.serial !== this.lastMouse) {
      if (this.lastMouse !== -1 && m.pos) {
        const i = this.items.findIndex((x) => !x.disabled && inRect(m.pos!, x.rect));
        if (i >= 0 && i !== this.index) {
          this.index = i;
          this.since = 0;
          this.sfx('uiMove');
        }
      }
      this.lastMouse = m.serial;
    }
    // a slider follows the finger (or the held mouse) while it stays down
    const ptr = pointer();
    if (this.drag) {
      const it = this.items.find((x) => x.id === this.drag);
      if (!ptr.down || !it) this.drag = null;
      else if (ptr.serial !== this.dragSerial && ptr.pos && !input.tap) {
        this.dragSerial = ptr.serial;
        return { type: 'set', id: it.id, value: sliderValueAt(it.rect, ptr.pos.x) };
      }
    }
    if (input.tap) {
      const i = hitTest(this.items, input.tap);
      if (i >= 0) {
        const it = this.items[i]!;
        this.index = i;
        this.since = 0;
        if (it.kind === 'slider') {
          this.drag = it.id;
          this.dragSerial = ptr.serial;
          this.sfx('uiMove');
          return { type: 'set', id: it.id, value: sliderValueAt(it.rect, input.tap.x) };
        }
        if (it.kind === 'choice') {
          const idx = choiceRects(it.rect, it.options ?? 2).findIndex((r) => inRect(input.tap!, inflate(r, 4)));
          this.sfx('uiSelect');
          if (idx < 0) return { type: 'adjust', id: it.id, dir: 1 };
          return { type: 'set', id: it.id, value: idx, index: idx };
        }
        return this.activate(it.id);
      }
    }
    const cur = this.current;
    if (input.backPressed) {
      this.sfx('uiBack');
      return { type: 'back' };
    }
    if (cur && (cur.kind === 'slider' || cur.kind === 'choice') && (input.leftPressed || input.rightPressed)) {
      this.sfx('uiMove');
      return { type: 'adjust', id: cur.id, dir: input.leftPressed ? -1 : 1 };
    }
    // several arrows can land in one step (fast typing, automation): apply them in order
    const dirs = (['up', 'down', 'left', 'right'] as const).filter((d) => input[`${d}Pressed`]);
    if (dirs.length) {
      for (const dir of dirs) {
        const n = nextInDirection(this.items, this.index, dir);
        if (n !== this.index && n >= 0) {
          this.index = n;
          this.since = 0;
          this.sfx('uiMove');
        }
      }
      return null;
    }
    if (input.confirmPressed && cur && !cur.disabled) return this.activate(cur.id);
    return null;
  }

  private activate(id: string): NavEvent {
    this.pressedId = id;
    this.pressT = 0;
    this.sfx('uiSelect');
    return { type: 'activate', id };
  }
}

// ───────────────────────────────────────────── the language pill

/** The EN | ES pill (tap or click toggles; L anywhere). Draws inside `r`; the tap target is hitRect(r). */
export function drawLangPill(ctx: CanvasRenderingContext2D, r: Rect, lang: 'en' | 'es', st: WidgetState): void {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  roundRect(ctx, r.x, r.y + 4, r.w, r.h, r.h / 2);
  ctx.fill();
  roundRect(ctx, r.x, r.y, r.w, r.h, r.h / 2);
  ctx.fillStyle = highContrast() ? '#000' : 'rgba(31, 26, 43, 0.95)';
  ctx.fill();
  ctx.lineWidth = highContrast() ? 3 : 2;
  ctx.strokeStyle = highContrast() ? '#fff' : 'rgba(255,244,230,0.25)';
  ctx.stroke();
  const half = r.w / 2;
  (['en', 'es'] as const).forEach((l, i) => {
    const on = l === lang;
    const x = r.x + i * half;
    if (on) {
      roundRect(ctx, x + 5, r.y + 5, half - 10, r.h - 10, (r.h - 10) / 2);
      ctx.fillStyle = C.pink;
      ctx.fill();
    }
    drawText(ctx, l.toUpperCase(), x + half / 2, r.y + r.h / 2 + 1, {
      size: 24, weight: 700, align: 'center', baseline: 'middle', color: on ? C.outline : dimInk(), outline: false,
    });
  });
  ctx.restore();
  if (st.focused) drawFocusRing(ctx, r, st.t, r.h / 2);
}
