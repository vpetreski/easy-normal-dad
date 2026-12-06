/** Colour helpers (pure, Node-safe). Results are memoised so per-frame calls do not churn strings. */

export type RGBA = [number, number, number, number];

const memo = new Map<string, string>();
const MEMO_CAP = 2048;

function remember(key: string, make: () => string): string {
  const hit = memo.get(key);
  if (hit !== undefined) return hit;
  const v = make();
  if (memo.size >= MEMO_CAP) memo.clear();
  memo.set(key, v);
  return v;
}

const clamp255 = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));

/** Parse `#rgb`, `#rrggbb`, `#rrggbbaa`, `rgb(...)` or `rgba(...)`. Unknown input parses as opaque black. */
export function parseColor(css: string): RGBA {
  const s = css.trim();
  if (s[0] === '#') {
    const h = s.slice(1);
    if (h.length === 3 || h.length === 4) {
      const n = [...h].map((c) => parseInt(c + c, 16));
      return [n[0] ?? 0, n[1] ?? 0, n[2] ?? 0, h.length === 4 ? (n[3] ?? 255) / 255 : 1];
    }
    if (h.length === 6 || h.length === 8) {
      const p = (i: number) => parseInt(h.slice(i, i + 2), 16);
      return [p(0), p(2), p(4), h.length === 8 ? p(6) / 255 : 1];
    }
    return [0, 0, 0, 1];
  }
  const m = /^rgba?\(([^)]+)\)$/i.exec(s);
  if (m && m[1]) {
    const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0, parts[3] ?? 1];
  }
  return [0, 0, 0, 1];
}

const hex2 = (v: number): string => clamp255(v).toString(16).padStart(2, '0');

export function toHex(c: RGBA): string {
  return `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}`;
}

/** Mix two colours: t=0 → a, t=1 → b. Returns `#rrggbb`. */
export function mix(a: string, b: string, t: number): string {
  return remember(`m${a}|${b}|${t.toFixed(3)}`, () => {
    const x = parseColor(a), y = parseColor(b);
    return toHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t, 1]);
  });
}

/** Lighten (amount > 0, toward white) or darken (amount < 0, toward a cool near-black). amount in [-1, 1]. */
export function shade(c: string, amount: number): string {
  return amount >= 0 ? mix(c, '#ffffff', amount) : mix(c, '#140c1c', -amount);
}

/** CSS rgba() string with the given alpha (multiplied with the colour's own alpha). */
export function rgba(c: string, alpha: number): string {
  const a = alpha < 0 ? 0 : alpha > 1 ? 1 : alpha;
  return remember(`a${c}|${a.toFixed(3)}`, () => {
    const p = parseColor(c);
    return `rgba(${clamp255(p[0])},${clamp255(p[1])},${clamp255(p[2])},${+(a * p[3]).toFixed(3)})`;
  });
}

/** Relative luminance (0..1), handy for picking outline colours. */
export function luminance(c: string): number {
  const p = parseColor(c);
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(p[0]) + 0.7152 * f(p[1]) + 0.0722 * f(p[2]);
}

/** The outline colour for a fill: the fill darkened and slightly desaturated toward ink. */
export function outlineOf(c: string): string {
  return shade(c, -0.55);
}
