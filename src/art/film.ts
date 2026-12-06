import type { Take } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';
import { type Ctx, clamp, ctx2d, fillRR, hash, lerp, line, makeCanvas, rr } from './util';

// ───────────────────────────── film look

const FRAMES = 4; // grain frames, cycled at 24 fps
const OW = VIEW_W / 2, OH = VIEW_H / 2; // overlay resolution: half the view, grain cells of 2 design px
let overlays: HTMLCanvasElement[] | null = null;

/**
 * The film overlay, pre-composited once per grain frame: a faint warm grade, the vignette and the grain in one
 * canvas, so the per-frame cost is a single drawImage (one full-screen pass, cheap even without a GPU).
 */
function filmOverlays(): HTMLCanvasElement[] {
  if (overlays) return overlays;
  overlays = [];
  for (let k = 0; k < FRAMES; k++) {
    const cv = makeCanvas(OW, OH);
    const c = ctx2d(cv);
    c.fillStyle = 'rgba(255,170,90,0.035)';
    c.fillRect(0, 0, OW, OH);
    const g = c.createRadialGradient(OW / 2, OH * 0.51, OH * 0.22, OW / 2, OH / 2, OH * 1.1);
    g.addColorStop(0, 'rgba(8,4,14,0)');
    g.addColorStop(0.55, 'rgba(8,4,14,0.12)');
    g.addColorStop(0.82, 'rgba(8,4,14,0.45)');
    g.addColorStop(1, 'rgba(8,4,14,0.8)');
    c.fillStyle = g;
    c.fillRect(0, 0, OW, OH);
    // grain: black and white specks over the composited overlay
    const img = c.getImageData(0, 0, OW, OH);
    const d = img.data;
    let s = (0x2545f491 ^ Math.imul(k + 1, 0x9e3779b9)) >>> 0 || 1;
    for (let i = 0; i < d.length; i += 4) {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      const v = ((s >>> 0) % 1000) / 1000 - 0.5; // -0.5..0.5
      const a = Math.pow(Math.abs(v) * 2, 1.6) * 0.045; // speck strength
      if (a < 0.004) continue;
      const target = v > 0 ? 255 : 0;
      const a0 = (d[i + 3] ?? 0) / 255;
      const outA = a + a0 * (1 - a);
      if (outA <= 0) continue;
      for (let ch = 0; ch < 3; ch++) d[i + ch] = Math.round((target * a + (d[i + ch] ?? 0) * a0 * (1 - a)) / outA);
      d[i + 3] = Math.round(outA * 255);
    }
    c.putImageData(img, 0, 0);
    overlays.push(cv);
  }
  return overlays;
}

/** Vignette + animated grain + a faint warm grade over the whole view. intensity 0..1. */
export function drawFilmLook(c: Ctx, t: number, intensity: number): void {
  const k = clamp(intensity, 0, 1);
  if (k <= 0) return;
  const ov = filmOverlays();
  const frame = Math.floor(t * 24);
  const img = ov[frame % ov.length];
  if (!img) return;
  c.save();
  c.globalCompositeOperation = 'source-over';
  c.globalAlpha = k;
  // a small per-frame jitter so the grain never sits still
  const jx = (hash(frame) - 0.5) * 6, jy = (hash(frame + 99) - 0.5) * 6;
  c.drawImage(img, jx - 4, jy - 4, VIEW_W + 8, VIEW_H + 8);
  c.restore();
}

// ───────────────────────────── clapperboard

const easeOutBack = (x: number): number => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const easeIn = (x: number): number => x * x * x;

const BW = 520, BH = 300, BAR = 52;

function stripes(c: Ctx, x: number, y: number, w: number, h: number, offset: number): void {
  c.save();
  c.beginPath();
  rr(c, x, y, w, h, 6);
  c.clip();
  c.fillStyle = '#f7f4ec';
  c.fillRect(x, y, w, h);
  c.fillStyle = '#1b1c22';
  for (let sx = x - h * 2 + offset; sx < x + w + h; sx += 64) {
    c.beginPath();
    c.moveTo(sx, y + h);
    c.lineTo(sx + 32, y + h);
    c.lineTo(sx + 32 + h * 0.8, y);
    c.lineTo(sx + h * 0.8, y);
    c.closePath();
    c.fill();
  }
  c.fillStyle = 'rgba(255,255,255,0.18)';
  c.fillRect(x, y + 2, w, 4);
  c.restore();
  c.beginPath();
  rr(c, x, y, w, h, 6);
  c.lineWidth = 3;
  c.strokeStyle = '#0b0b0f';
  c.stroke();
}

function chalk(c: Ctx, text: string, x: number, y: number, size: number, align: CanvasTextAlign = 'left'): void {
  c.font = `700 ${size}px Fredoka, system-ui, sans-serif`;
  c.textAlign = align;
  c.textBaseline = 'alphabetic';
  c.fillStyle = 'rgba(255,255,255,0.22)';
  c.fillText(text, x + 1.2, y + 0.8);
  c.fillStyle = 'rgba(246,244,236,0.94)';
  c.fillText(text, x, y);
}

/**
 * The clapperboard: swings in (0..0.28), the clapper snaps shut exactly at progress 0.5 (sync the 'clapper'
 * sound there), holds, then swings away (0.78..1). A dim covers the screen behind it.
 */
export function drawClapperboard(c: Ctx, take: Take, progress: number, scene: string): void {
  const p = clamp(progress, 0, 1);
  const dim = p < 0.12 ? p / 0.12 : p > 0.85 ? (1 - p) / 0.15 : 1;
  c.save();
  c.fillStyle = `rgba(6,4,12,${(0.6 * dim).toFixed(3)})`;
  c.fillRect(0, 0, VIEW_W, VIEW_H);

  const inT = easeOutBack(clamp(p / 0.28, 0, 1));
  const outT = easeIn(clamp((p - 0.78) / 0.22, 0, 1));
  const impact = p >= 0.5 && p < 0.6 ? Math.sin((p - 0.5) * 160) * (0.6 - p) * 50 : 0;
  const cx = VIEW_W / 2 + lerp(-260, 0, inT) + outT * 520;
  const cy = VIEW_H / 2 + 24 + lerp(VIEW_H * 0.85, 0, inT) - outT * VIEW_H * 0.95 + impact;
  const rot = lerp(-0.55, -0.04, inT) + outT * 0.7;
  c.translate(cx, cy);
  c.rotate(rot);

  // soft shadow
  c.fillStyle = 'rgba(0,0,0,0.35)';
  c.beginPath();
  rr(c, -BW / 2 + 10, -BH / 2 + 16, BW, BH, 14);
  c.fill();
  // slate
  const g = c.createLinearGradient(-BW / 2, -BH / 2, BW / 2, BH / 2);
  g.addColorStop(0, '#34363e');
  g.addColorStop(1, '#1d1e24');
  fillRR(c, -BW / 2, -BH / 2, BW, BH, 14, g, '#0b0b0f', 4);
  // chalk smudges
  for (let i = 0; i < 7; i++) {
    c.fillStyle = 'rgba(255,255,255,0.022)';
    c.beginPath();
    c.ellipse(-BW / 2 + 60 + hash(i * 3) * (BW - 120), -BH / 2 + 50 + hash(i * 7) * (BH - 100), 40, 14, hash(i) * 3, 0, Math.PI * 2);
    c.fill();
  }
  // grid
  const top = -BH / 2 + 18;
  const r1 = top + 62, r2 = r1 + 118;
  line(c, -BW / 2 + 16, r1, BW / 2 - 16, r1, 'rgba(245,242,232,0.8)', 3);
  line(c, -BW / 2 + 16, r2, BW / 2 - 16, r2, 'rgba(245,242,232,0.8)', 3);
  line(c, 0, r1, 0, r2, 'rgba(245,242,232,0.8)', 3);
  chalk(c, 'EASY, NORMAL, DAD', 0, top + 42, 34, 'center');
  chalk(c, 'SCENE', -BW / 2 + 30, r1 + 34, 22);
  chalk(c, 'TAKE', 22, r1 + 34, 22);
  chalk(c, scene, -BW / 4, r2 - 18, 64, 'center');
  chalk(c, String(take), BW / 4, r2 - 18, 64, 'center');
  chalk(c, 'DIR: THE DIRECTOR (11)', -BW / 2 + 30, r2 + 44, 26);
  chalk(c, 'ROLL A', BW / 2 - 30, r2 + 44, 18, 'right');

  // hinge bar on top of the slate
  const barY = -BH / 2 - BAR + 6;
  stripes(c, -BW / 2, barY, BW, BAR - 6, 0);
  // the clapper arm: open until 0.38, accelerates shut to 0 exactly at 0.5, tiny rebound after
  let a: number;
  if (p < 0.38) a = -0.55 + Math.sin(p * 18) * 0.02;
  else if (p < 0.5) a = -0.55 * (1 - easeIn((p - 0.38) / 0.12));
  else a = -Math.abs(Math.sin((p - 0.5) * 60)) * 0.08 * Math.max(0, 1 - (p - 0.5) * 12);
  c.save();
  c.translate(-BW / 2 + 4, barY);
  c.rotate(a);
  stripes(c, -4, -BAR + 4, BW, BAR - 6, 32);
  c.restore();
  // the hinge
  c.beginPath();
  c.arc(-BW / 2 + 8, barY - 1, 9, 0, Math.PI * 2);
  c.fillStyle = '#9aa2ad';
  c.fill();
  c.lineWidth = 3;
  c.strokeStyle = '#0b0b0f';
  c.stroke();
  // snap lines on impact
  if (p >= 0.5 && p < 0.62) {
    const k = 1 - (p - 0.5) / 0.12;
    c.lineCap = 'round';
    for (let i = 0; i < 5; i++) {
      const ang = -Math.PI / 2 + (i - 2) * 0.32;
      const r0 = 18 + (1 - k) * 24, r1b = r0 + 20 * k;
      const ox = BW / 2 - 16, oy = barY - 10;
      line(c, ox + Math.cos(ang) * r0, oy + Math.sin(ang) * r0, ox + Math.cos(ang) * r1b, oy + Math.sin(ang) * r1b, `rgba(255,240,180,${k.toFixed(3)})`, 5);
    }
  }
  c.restore();
}
