// Text on canvas: fonts, outline + shadow, measured wrapping and paragraphs.
import { C, FONT_DISPLAY, FONT_MONO, highContrast } from './theme';

export interface TextOpts {
  size?: number;
  weight?: 400 | 500 | 600 | 700;
  color?: string;
  align?: CanvasTextAlign;
  baseline?: CanvasTextBaseline;
  font?: 'display' | 'mono';
  /** Soft drop shadow (and, in high contrast, a dark outline) for text over scenery. */
  shadow?: boolean;
  maxWidth?: number;
  /** Outline colour (stroke under the fill); false = none even in high contrast. */
  outline?: string | false;
  outlineWidth?: number;
  alpha?: number;
  /** Strike-through progress 0..1 (left to right). */
  strike?: number;
  strikeColor?: string;
}

export function fontString(size: number, weight: number, kind: 'display' | 'mono' = 'display'): string {
  return `${weight} ${size}px ${kind === 'mono' ? FONT_MONO : FONT_DISPLAY}`;
}

export function applyFont(ctx: CanvasRenderingContext2D, o: TextOpts = {}): void {
  ctx.font = fontString(o.size ?? 24, o.weight ?? (o.font === 'mono' ? 400 : 600), o.font ?? 'display');
}

export function measureText(ctx: CanvasRenderingContext2D, text: string, o: TextOpts = {}): number {
  applyFont(ctx, o);
  return ctx.measureText(text).width;
}

export function drawText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, o: TextOpts = {}): void {
  if (!text) return;
  ctx.save();
  applyFont(ctx, o);
  ctx.textAlign = o.align ?? 'left';
  ctx.textBaseline = o.baseline ?? 'alphabetic';
  if (o.alpha !== undefined) ctx.globalAlpha *= o.alpha;
  const size = o.size ?? 24;
  const outline = o.outline === false ? null : o.outline ?? (o.shadow && highContrast() ? '#000' : null);
  if (o.shadow) {
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    const off = Math.max(2, size * 0.06);
    if (outline) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = (o.outlineWidth ?? Math.max(3, size * 0.12)) * 2;
      ctx.strokeStyle = 'rgba(0,0,0,0.5)';
      ctx.strokeText(text, x, y + off, o.maxWidth);
    } else ctx.fillText(text, x, y + off, o.maxWidth);
  }
  if (outline) {
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    ctx.lineWidth = (o.outlineWidth ?? Math.max(3, size * 0.12)) * 2;
    ctx.strokeStyle = outline;
    ctx.strokeText(text, x, y, o.maxWidth);
  }
  ctx.fillStyle = o.color ?? C.ink;
  ctx.fillText(text, x, y, o.maxWidth);
  if (o.strike && o.strike > 0) {
    let w = ctx.measureText(text).width;
    if (o.maxWidth) w = Math.min(w, o.maxWidth);
    const align = ctx.textAlign;
    const x0 = align === 'center' ? x - w / 2 : align === 'right' || align === 'end' ? x - w : x;
    const base = ctx.textBaseline;
    const midY = base === 'middle' ? y : base === 'top' ? y + size * 0.55 : y - size * 0.32;
    ctx.strokeStyle = o.strikeColor ?? C.red;
    ctx.lineWidth = Math.max(2, size * 0.1);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x0 - 2, midY);
    ctx.lineTo(x0 - 2 + (w + 4) * Math.min(1, o.strike), midY);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Greedy word wrap. Pure: `measure` returns a string's width (canvas measureText in the game, a fake in tests).
 * Explicit newlines break lines; a word longer than the width is split by characters.
 */
export function wrapText(text: string, maxWidth: number, measure: (s: string) => number): string[] {
  const out: string[] = [];
  for (const para of text.split('\n')) {
    const words = para.split(/ +/).filter((w, i, a) => w.length > 0 || a.length === 1);
    if (words.length === 0 || (words.length === 1 && words[0] === '')) {
      out.push('');
      continue;
    }
    let line = '';
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (measure(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) out.push(line);
      if (measure(word) <= maxWidth) {
        line = word;
        continue;
      }
      // the word alone is too wide: hard-split it
      let chunk = '';
      for (const ch of word) {
        if (chunk && measure(chunk + ch) > maxWidth) {
          out.push(chunk);
          chunk = ch;
        } else chunk += ch;
      }
      line = chunk;
    }
    out.push(line);
  }
  return out;
}

export interface ParagraphOpts extends TextOpts {
  lineHeight?: number;
  maxLines?: number;
}

/** Draw wrapped text starting at (x, y) (first baseline = y + size). Returns the height used. */
export function drawParagraph(
  ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, o: ParagraphOpts = {},
): number {
  applyFont(ctx, o);
  let lines = wrapText(text, width, (s) => ctx.measureText(s).width);
  if (o.maxLines && lines.length > o.maxLines) {
    lines = lines.slice(0, o.maxLines);
    lines[lines.length - 1] = `${lines[lines.length - 1]!.replace(/\s*\S*$/, '')}…`;
  }
  const size = o.size ?? 24;
  const lh = o.lineHeight ?? Math.round(size * 1.3);
  lines.forEach((line, i) => drawText(ctx, line, x, y + size + i * lh, { ...o, baseline: 'alphabetic' }));
  return lines.length * lh;
}

/** Height a paragraph would take, without drawing it. */
export function paragraphHeight(ctx: CanvasRenderingContext2D, text: string, width: number, o: ParagraphOpts = {}): number {
  applyFont(ctx, o);
  const n = wrapText(text, width, (s) => ctx.measureText(s).width).length;
  return Math.min(n, o.maxLines ?? n) * (o.lineHeight ?? Math.round((o.size ?? 24) * 1.3));
}

/** "1:05.3" (minutes:seconds.tenths); null or non-finite → "—". */
export function formatTime(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) return '—';
  const tenths = Math.floor(seconds * 10 + 1e-6);
  const m = Math.floor(tenths / 600);
  const s = Math.floor((tenths % 600) / 10);
  return `${m}:${String(s).padStart(2, '0')}.${tenths % 10}`;
}

/** "12 345" style grouping that reads well in both languages. */
export function formatScore(n: number): string {
  return String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
}
