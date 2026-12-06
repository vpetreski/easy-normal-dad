import type { Furniture, FurnitureKind, Rect, RoomTheme } from '../contracts';
import { ROOM_X, ROOM_Y, TILE } from '../contracts';
import { mix, rgba, shade } from './color';
import { type ThemePalette, palette } from './palette';
import {
  type Ctx, TAU, blit, circle, clamp, ctxScale, drawGlow, dropShadow, ellipse, fillRR, glowSprite, hash, heartPath, line,
  rr, sprite, starPath, tintedGlow,
} from './util';

type Rot = 0 | 90 | 180 | 270;

interface P {
  w: number;
  h: number;
  rot: Rot;
  pal: ThemePalette;
  k: number;
  hide: boolean;
  theme: RoomTheme;
}

const PAD = 18;

// ───────────────────────────── shared building blocks

/** A box seen in 3/4: a top face over a front face of height H, outlined, lit from the top-left. */
function box(c: Ctx, x: number, y: number, w: number, h: number, H: number, top: string, front: string, r = 6): void {
  const ol = shade(front, -0.55);
  c.beginPath();
  rr(c, x, y, w, h, r);
  const fg = c.createLinearGradient(0, y + h - H, 0, y + h);
  fg.addColorStop(0, front);
  fg.addColorStop(1, shade(front, -0.18));
  c.fillStyle = fg;
  c.fill();
  c.beginPath();
  rr(c, x, y, w, h - H, r);
  const tg = c.createLinearGradient(x, y, x + w * 0.7, y + h - H);
  tg.addColorStop(0, shade(top, 0.14));
  tg.addColorStop(1, shade(top, -0.05));
  c.fillStyle = tg;
  c.fill();
  line(c, x + 2, y + h - H, x + w - 2, y + h - H, rgba(ol, 0.35), 1.4);
  line(c, x + r * 0.6, y + 1.6, x + w - r, y + 1.6, 'rgba(255,255,255,0.45)', 1.4);
  c.beginPath();
  rr(c, x, y, w, h, r);
  c.lineWidth = 2.4;
  c.strokeStyle = ol;
  c.stroke();
}

function shadowRect(c: Ctx, p: P, x: number, y: number, w: number, h: number, r = 6, lift = 0): void {
  dropShadow(c, p.k, (cc) => rr(cc, x, y, w, h, r), 9 + lift, 4 + lift * 0.5, 5 + lift, 0.34);
}

/** The dark space under a hideable piece, with two legs. */
function underGap(c: Ctx, x: number, y: number, w: number, hgt: number, leg: string): void {
  const g = c.createLinearGradient(0, y, 0, y + hgt);
  g.addColorStop(0, 'rgba(10,5,18,0.95)');
  g.addColorStop(1, 'rgba(10,5,18,0.7)');
  c.fillStyle = g;
  c.fillRect(x + 3, y, w - 6, hgt);
  fillRR(c, x + 2, y - 1, 6, hgt + 1, 1.5, leg, shade(leg, -0.5), 1.2);
  fillRR(c, x + w - 8, y - 1, 6, hgt + 1, 1.5, leg, shade(leg, -0.5), 1.2);
}

/** Run `fn` in a frame rotated by `rot` within the rect; fn gets the local width/height. */
function rotFrame(c: Ctx, x: number, y: number, w: number, h: number, rot: Rot, fn: (lw: number, lh: number) => void): void {
  c.save();
  c.translate(x + w / 2, y + h / 2);
  c.rotate((rot * Math.PI) / 180);
  const side = rot === 90 || rot === 270;
  const lw = side ? h : w, lh = side ? w : h;
  c.translate(-lw / 2, -lh / 2);
  fn(lw, lh);
  c.restore();
}

function porthole(c: Ctx, cx: number, cy: number, r: number, glass: string, ol: string, water: boolean, glow?: string): void {
  const g = c.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  g.addColorStop(0, '#f6f8fb');
  g.addColorStop(1, '#8e9aab');
  circle(c, cx, cy, r, g, ol, 2);
  const gr = r * 0.74;
  circle(c, cx, cy, gr, glass, rgba(ol, 0.8), 1.4);
  if (water) {
    c.save();
    c.beginPath();
    c.arc(cx, cy, gr, 0, TAU);
    c.clip();
    c.fillStyle = '#3a8fe0';
    c.fillRect(cx - gr, cy + gr * 0.15, gr * 2, gr);
    line(c, cx - gr, cy + gr * 0.15, cx + gr, cy + gr * 0.15, 'rgba(200,240,255,0.6)', 1.2);
    c.restore();
  }
  if (glow) circle(c, cx, cy, gr * 0.7, glow);
  c.beginPath();
  c.arc(cx, cy, gr - 2, Math.PI * 1.05, Math.PI * 1.45);
  c.lineWidth = 2;
  c.strokeStyle = 'rgba(255,255,255,0.6)';
  c.stroke();
}

const BOOK_COLS = ['#e05a47', '#3d7cc9', '#f2b84b', '#4fae7b', '#8d5cc4', '#e88aa8', '#2f4f6f', '#d9762b'];

// ───────────────────────────── pieces (origin = the piece's top-left, design px)

function washerIdle(c: Ctx, p: P, dryer: boolean): void {
  const { w, h } = p;
  const H = h * 0.6;
  const inset = 3;
  shadowRect(c, p, inset, 2, w - inset * 2, h - 2, 8);
  const top = dryer ? '#aab4c1' : '#ffffff', front = dryer ? '#7e8a99' : '#e9eef4';
  box(c, inset, 2, w - inset * 2, h - 4, H, top, front, 8);
  const ol = shade(front, -0.55);
  const th = h - 4 - H;
  fillRR(c, inset + 5, 5, w - inset * 2 - 10, th * 0.5, 3, dryer ? '#8d98a6' : '#dde4ec', rgba(ol, 0.4), 1);
  circle(c, w - inset - 11, 5 + th * 0.25, 3, '#f4f7fa', ol, 1.1);
  for (let i = 0; i < 2; i++) circle(c, inset + 11 + i * 6, 5 + th * 0.25, 1.4, i ? '#7cffb2' : '#ffd166');
  if (dryer) for (let i = 0; i < 4; i++) line(c, w / 2 - 9 + i * 6, 5 + th * 0.75, w / 2 - 6 + i * 6, 5 + th * 0.75, '#4c5664', 1.4);
  const r = Math.min(w - 10, H) * 0.38;
  porthole(c, w / 2, h - 2 - H / 2, r, dryer ? '#4a2c1e' : '#1d2c44', ol, !dryer, dryer ? 'rgba(255,140,60,0.25)' : undefined);
}

function laundryBasket(c: Ctx, p: P): void {
  const { w, h, pal } = p;
  const bx = w * 0.08, bw = w * 0.84, rimH = Math.min(h * 0.32, 18), by = h * 0.12;
  dropShadow(c, p.k, (cc) => cc.ellipse(w / 2, h * 0.6, bw / 2, h * 0.38, 0, 0, TAU), 9, 4, 5, 0.32);
  const wick = mix('#d9a560', pal.wood, 0.35);
  const ol = shade(wick, -0.55);
  // body: a tapered tub
  c.beginPath();
  c.moveTo(bx, by + rimH / 2);
  c.lineTo(bx + bw * 0.06, h - 4);
  c.quadraticCurveTo(w / 2, h + 1, bx + bw * 0.94, h - 4);
  c.lineTo(bx + bw, by + rimH / 2);
  c.closePath();
  const g = c.createLinearGradient(bx, 0, bx + bw, 0);
  g.addColorStop(0, shade(wick, 0.12));
  g.addColorStop(1, shade(wick, -0.15));
  c.fillStyle = g;
  c.fill();
  c.save();
  c.clip();
  for (let row = 0; row < 8; row++) {
    const yy = by + rimH / 2 + 3 + row * 5;
    for (let i = -1; i < 10; i++) {
      const xx = bx + i * 7 + (row % 2) * 3.5;
      fillRR(c, xx, yy, 5.4, 3.2, 1.5, rgba(shade(wick, -0.25), 0.55));
    }
  }
  c.restore();
  c.lineWidth = 2.3;
  c.strokeStyle = ol;
  c.stroke();
  // rim + opening with clothes
  ellipse(c, w / 2, by + rimH / 2, bw / 2, rimH / 2, shade(wick, 0.1), ol, 2.3);
  ellipse(c, w / 2, by + rimH / 2 + 0.5, bw / 2 - 4, rimH / 2 - 3, '#5a3a1e');
  const cols = [pal.fabric, pal.fabricB, '#ffffff', pal.accentB];
  for (let i = 0; i < 5; i++) {
    const a = i / 4;
    ellipse(c, bx + 8 + a * (bw - 16), by + rimH * 0.35 - Math.sin(a * Math.PI) * 4, 8, 5.5, cols[i % 4] ?? '#fff', rgba(ol, 0.6), 1.2, a - 0.5);
  }
  // a stray striped sock over the edge
  c.save();
  c.translate(bx + bw - 6, by + rimH * 0.5);
  c.rotate(0.5);
  fillRR(c, -3, 0, 7, 16, 3.5, '#9fb4d8', '#3e4f72', 1.4);
  line(c, -2.5, 6, 3.5, 6, '#3e4f72', 1.3);
  line(c, -2.5, 10, 3.5, 10, '#3e4f72', 1.3);
  c.restore();
  // handles
  fillRR(c, bx + 2, by + rimH + 3, 7, 3.5, 1.7, '#4a2c14');
  fillRR(c, bx + bw - 9, by + rimH + 3, 7, 3.5, 1.7, '#4a2c14');
}

function shelf(c: Ctx, p: P): void {
  const { w, h, pal } = p;
  const H = h * 0.68;
  shadowRect(c, p, 2, 2, w - 4, h - 3, 4);
  box(c, 2, 2, w - 4, h - 4, H, pal.wood, shade(pal.wood, -0.25), 4);
  const fy = h - 2 - H;
  fillRR(c, 6, fy + 3, w - 12, H - 6, 2, shade(pal.wood, -0.62));
  const rows = H > 40 ? 2 : 1;
  const rowH = (H - 6) / rows;
  for (let r = 0; r < rows; r++) {
    const base = fy + 3 + rowH * (r + 1);
    line(c, 5, base, w - 5, base, shade(pal.wood, -0.1), 2.6);
    let x = 9;
    let i = 0;
    while (x < w - 14) {
      const v = hash(i * 7 + r * 13 + w);
      if (v < 0.45) {
        // detergent jug
        const bh = rowH * 0.7, bw2 = 10;
        const col = [pal.accent, pal.fabricB, pal.accentB, '#ff8a5b'][Math.floor(v * 9) % 4] ?? pal.accent;
        fillRR(c, x, base - bh - 1, bw2, bh, 3, col, shade(col, -0.5), 1.2);
        fillRR(c, x + 3, base - bh - 4, 4, 3.5, 1, '#ffffff', shade(col, -0.5), 1);
        fillRR(c, x + 2, base - bh * 0.6, bw2 - 4, bh * 0.3, 1, 'rgba(255,255,255,0.75)');
        x += bw2 + 4;
      } else {
        // folded towels
        const tw = 16;
        for (let k = 0; k < 3; k++) {
          const col = [pal.fabric, '#ffffff', pal.fabricB][(k + i) % 3] ?? '#fff';
          fillRR(c, x, base - 5 - k * 5, tw, 5, 2, col, shade(col, -0.45), 1);
        }
        x += tw + 4;
      }
      i++;
    }
  }
}

function cabinet(c: Ctx, p: P): void {
  const { w, h, pal, theme } = p;
  const H = h * 0.6;
  const body = theme === 'kids' ? mix(pal.fabric, '#ffffff', 0.35) : pal.wood;
  shadowRect(c, p, 2, 2, w - 4, h - 3, 5);
  box(c, 2, 2, w - 4, h - 4, H, shade(body, 0.05), shade(body, -0.12), 5);
  const fy = h - 2 - H;
  const n = w > 60 ? 2 : 1;
  const dw = (w - 12) / n;
  for (let i = 0; i < n; i++) {
    const dx = 6 + i * dw;
    fillRR(c, dx + 1, fy + 4, dw - 2, H - 8, 3, shade(body, -0.06), shade(body, -0.5), 1.4);
    c.beginPath();
    rr(c, dx + 4, fy + 7, dw - 8, H - 14, 2);
    c.lineWidth = 1;
    c.strokeStyle = rgba(shade(body, -0.5), 0.45);
    c.stroke();
    const kx = n === 2 ? (i === 0 ? dx + dw - 6 : dx + 6) : dx + dw - 7;
    circle(c, kx, fy + H / 2, 2.2, '#e8c15a', '#7a5a1a', 1);
  }
  // something on top
  const ty = (h - 4 - H) / 2 + 2;
  ellipse(c, w * 0.7, ty, 6, 4, pal.accent, shade(pal.accent, -0.5), 1.4);
  ellipse(c, w * 0.7 - 1.5, ty - 1.2, 2, 1.2, 'rgba(255,255,255,0.6)');
}

function bed(c: Ctx, p: P): void {
  const { w, h, pal, rot, theme } = p;
  const gapH = p.hide ? 8 : 4;
  const bandH = 5;
  const topH = h - gapH - bandH;
  shadowRect(c, p, 1, 2, w - 2, h - 2, 8);
  underGap(c, 0, h - gapH, w, gapH, pal.woodDark);
  fillRR(c, 0, topH - 4, w, bandH + 6, 4, pal.woodDark, shade(pal.woodDark, -0.5), 2);
  rotFrame(c, 0, 0, w, topH, rot, (lw, lh) => {
    const ol = shade(pal.wood, -0.55);
    fillRR(c, 0, 0, lw, lh, 7, pal.wood, ol, 2.4);
    const hb = Math.min(12, lh * 0.12);
    fillRR(c, -1, -1, lw + 2, hb + 2, 6, pal.woodDark, shade(pal.woodDark, -0.5), 2.2);
    line(c, 4, 2, lw - 4, 2, 'rgba(255,255,255,0.3)', 1.4);
    fillRR(c, 4, hb, lw - 8, lh - hb - 4, 6, '#f7f3ee', '#b8aea4', 1.4);
    // pillows
    const nP = lw > 80 ? 2 : 1;
    const pw = (lw - 14) / nP;
    for (let i = 0; i < nP; i++) {
      const px = 7 + i * pw;
      fillRR(c, px + 1, hb + 3, pw - 2, Math.min(18, lh * 0.16), 7, '#ffffff', '#b9b1aa', 1.6);
      line(c, px + 5, hb + 3 + Math.min(18, lh * 0.16) / 2, px + pw - 6, hb + 3 + Math.min(18, lh * 0.16) / 2, 'rgba(160,150,140,0.35)', 1.2);
    }
    // duvet
    const dy = hb + Math.min(18, lh * 0.16) + 8;
    const dh = lh - dy - 2;
    const duvet = theme === 'kids' ? pal.fabric : theme === 'office' ? pal.fabric : pal.fabricB;
    const dol = shade(duvet, -0.55);
    c.beginPath();
    rr(c, 1, dy, lw - 2, dh, 9);
    const dg = c.createLinearGradient(0, dy, lw, dy + dh);
    dg.addColorStop(0, shade(duvet, 0.15));
    dg.addColorStop(1, shade(duvet, -0.12));
    c.fillStyle = dg;
    c.fill();
    c.save();
    c.clip();
    if (theme === 'kids') {
      for (let i = 0; i < 9; i++) {
        c.beginPath();
        starPath(c, 8 + hash(i * 3 + 1) * (lw - 16), dy + 12 + hash(i * 5 + 2) * (dh - 18), 3.5, 0.45);
        c.fillStyle = '#fff6c2';
        c.fill();
      }
    } else if (theme === 'hallway' || theme === 'laundry') {
      for (let x = 6; x < lw; x += 12) line(c, x, dy, x, dy + dh, rgba('#ffffff', 0.18), 4);
    } else {
      for (let i = 0; i < 12; i++) circle(c, 6 + hash(i * 11) * (lw - 12), dy + 8 + hash(i * 17) * (dh - 12), 1.6, rgba('#ffffff', 0.3));
    }
    // folds
    for (let i = 1; i < 3; i++) {
      c.beginPath();
      c.moveTo(lw * 0.15 * i, dy + dh * 0.35);
      c.quadraticCurveTo(lw * 0.3 * i, dy + dh * 0.55, lw * 0.22 * i + 6, dy + dh * 0.9);
      c.lineWidth = 1.4;
      c.strokeStyle = rgba(dol, 0.25);
      c.stroke();
    }
    c.restore();
    // folded-back band
    fillRR(c, 1, dy, lw - 2, 9, 5, shade(duvet, 0.35), dol, 1.4);
    c.beginPath();
    rr(c, 1, dy, lw - 2, dh, 9);
    c.lineWidth = 2;
    c.strokeStyle = dol;
    c.stroke();
  });
}

function couch(c: Ctx, p: P): void {
  const { w, h, pal, rot } = p;
  const gapH = p.hide ? 7 : 3;
  const skirt = 8;
  const topH = h - gapH - skirt;
  const fab = pal.fabric;
  const ol = shade(fab, -0.55);
  shadowRect(c, p, 1, 2, w - 2, h - 2, 9);
  underGap(c, 2, h - gapH, w - 4, gapH, pal.woodDark);
  fillRR(c, 1, topH - 6, w - 2, skirt + 6, 6, shade(fab, -0.22), ol, 2.2);
  rotFrame(c, 0, 0, w, topH, rot, (lw, lh) => {
    fillRR(c, 0, 0, lw, lh, 10, shade(fab, -0.08), ol, 2.4);
    const back = lh * 0.34, arm = Math.min(14, lw * 0.14);
    fillRR(c, 2, 2, lw - 4, back, 9, shade(fab, 0.05), ol, 1.8);
    line(c, 8, 5, lw - 8, 5, 'rgba(255,255,255,0.35)', 2);
    fillRR(c, 0, back * 0.5, arm, lh - back * 0.5, 7, shade(fab, 0.02), ol, 2);
    fillRR(c, lw - arm, back * 0.5, arm, lh - back * 0.5, 7, shade(fab, 0.02), ol, 2);
    const n = Math.max(2, Math.round((lw - arm * 2) / 46));
    const cw = (lw - arm * 2 - 4) / n;
    for (let i = 0; i < n; i++) {
      const cx = arm + 2 + i * cw;
      const g = c.createLinearGradient(cx, back, cx + cw, lh);
      g.addColorStop(0, shade(fab, 0.2));
      g.addColorStop(1, shade(fab, -0.05));
      fillRR(c, cx + 1, back + 1, cw - 2, lh - back - 4, 7, g, ol, 1.6);
      circle(c, cx + cw / 2, back + (lh - back) / 2, 1.3, rgba(ol, 0.5));
    }
    c.save();
    c.translate(arm + 12, back + 6);
    c.rotate(-0.35);
    fillRR(c, -8, -8, 16, 16, 5, pal.accent, shade(pal.accent, -0.5), 1.6);
    c.beginPath();
    heartPath(c, 0, 0, 8);
    c.fillStyle = rgba('#ffffff', 0.6);
    c.fill();
    c.restore();
  });
}

function deskTop(c: Ctx, p: P, items: boolean): number {
  const { w, h, pal } = p;
  const gapH = p.hide ? 11 : 9;
  const apron = 6;
  const topH = h - gapH - apron;
  shadowRect(c, p, 1, 2, w - 2, h - 2, 5);
  underGap(c, 1, h - gapH, w - 2, gapH, pal.woodDark);
  fillRR(c, 0, topH - 4, w, apron + 4, 3, shade(pal.wood, -0.28), shade(pal.wood, -0.6), 2);
  const tg = c.createLinearGradient(0, 0, w, topH);
  tg.addColorStop(0, shade(pal.wood, 0.14));
  tg.addColorStop(1, shade(pal.wood, -0.06));
  fillRR(c, 0, 0, w, topH, 4, tg, shade(pal.wood, -0.6), 2.4);
  for (let i = 1; i < 4; i++) {
    c.beginPath();
    c.moveTo(4, (topH * i) / 4);
    c.bezierCurveTo(w * 0.3, (topH * i) / 4 - 2, w * 0.6, (topH * i) / 4 + 2, w - 4, (topH * i) / 4);
    c.lineWidth = 1;
    c.strokeStyle = rgba(shade(pal.wood, -0.4), 0.3);
    c.stroke();
  }
  line(c, 4, 2, w - 4, 2, 'rgba(255,255,255,0.35)', 1.4);
  if (items) {
    rotFrame(c, 0, 0, w, topH, p.rot, (lw, lh) => {
      c.save();
      c.translate(lw * 0.3, lh * 0.5);
      c.rotate(-0.15);
      fillRR(c, -10, -13, 20, 26, 1.5, '#fbfaf6', '#a59e94', 1.2);
      for (let i = 0; i < 4; i++) line(c, -6, -7 + i * 5, 6 - (i % 2) * 4, -7 + i * 5, '#9fb0c8', 1.2);
      c.restore();
      c.save();
      c.translate(lw * 0.52, lh * 0.62);
      c.rotate(0.7);
      fillRR(c, -11, -1.6, 20, 3.2, 1, '#f2c14e', '#8a6a1a', 1);
      fillRR(c, 8, -1.6, 3, 3.2, 0.6, '#ff8fa3');
      c.restore();
      circle(c, lw * 0.78, lh * 0.4, 6, '#ffffff', '#8a8580', 1.6);
      circle(c, lw * 0.78, lh * 0.4, 4, '#6b3d1f');
      fillRR(c, lw * 0.78 + 5, lh * 0.4 - 2, 4, 4, 1.5, '#ffffff', '#8a8580', 1.2);
      fillRR(c, lw * 0.12, lh * 0.18, 9, 9, 1, '#ffe066', '#b39a2a', 1);
    });
  }
  return topH;
}

function desk(c: Ctx, p: P): void {
  deskTop(c, p, true);
}

/** Where the terminal screen of a monitor-desk sits (relative to the piece). */
function screenRect(w: number, h: number): Rect {
  const topH = h - 17;
  const sw = Math.min(w * 0.56, 120), sh = Math.min(topH * 0.5, 44);
  return { x: (w - sw) / 2 + 3, y: 6, w: sw - 6, h: sh - 6 };
}

function monitorDesk(c: Ctx, p: P): void {
  const { w, h, pal } = p;
  const topH = deskTop(c, p, false);
  const s = screenRect(w, h);
  // monitor stand + body
  fillRR(c, w / 2 - 9, s.y + s.h + 6, 18, 6, 2, '#2b2f38', '#111318', 1.2);
  fillRR(c, w / 2 - 3, s.y + s.h + 2, 6, 6, 1, '#3a3f4a');
  fillRR(c, s.x - 3, s.y - 3, s.w + 6, s.h + 6, 4, '#1d2028', '#0b0c10', 2.2);
  fillRR(c, s.x, s.y, s.w, s.h, 2, '#07110c');
  line(c, s.x - 1, s.y - 1.5, s.x + s.w * 0.6, s.y - 1.5, 'rgba(255,255,255,0.18)', 1);
  // keyboard + mouse + mug
  const ky = s.y + s.h + 15;
  const kw = Math.min(w * 0.42, 70);
  if (ky + 10 < topH) {
    fillRR(c, w / 2 - kw / 2, ky, kw, 10, 2, '#e9ecf1', '#596070', 1.4);
    for (let r = 0; r < 2; r++) for (let i = 0; i < Math.floor(kw / 6) - 1; i++) fillRR(c, w / 2 - kw / 2 + 3 + i * 6, ky + 2 + r * 4, 4.4, 2.6, 0.6, '#c3c8d1');
    ellipse(c, w / 2 + kw / 2 + 9, ky + 5, 3.5, 5, '#e9ecf1', '#596070', 1.4);
  }
  circle(c, w * 0.12 + 4, topH * 0.7, 5.5, pal.accent, shade(pal.accent, -0.55), 1.6);
  circle(c, w * 0.12 + 4, topH * 0.7, 3.6, '#4a2a14');
  // a cable to the floor
  c.beginPath();
  c.moveTo(w - 10, s.y + s.h);
  c.bezierCurveTo(w - 4, topH, w + 6, h - 6, w + 10, h + 4);
  c.lineWidth = 2;
  c.strokeStyle = '#1b1e25';
  c.stroke();
}

const TERM: { text: string; color: string }[] = [
  { text: '> find ./ -name "sock*"', color: '#7CFFB2' },
  { text: '  ./laundry/sock-left', color: '#c8f7da' },
  { text: '? Allow washer.ts', color: '#FFB454' },
  { text: '  to go faster? (y/n)', color: '#FFB454' },
  { text: '> npm install socks', color: '#7CFFB2' },
  { text: '  added 1 pair', color: '#c8f7da' },
];

function animMonitor(c: Ctx, x: number, y: number, w: number, h: number, t: number): void {
  const s = screenRect(w, h);
  const sx = x + s.x, sy = y + s.y;
  c.save();
  c.beginPath();
  c.rect(sx, sy, s.w, s.h);
  c.clip();
  const lh = Math.max(5, Math.min(7, s.h / 5.4));
  c.font = `700 ${(lh * 0.86).toFixed(1)}px "JetBrains Mono", ui-monospace, monospace`;
  c.textBaseline = 'top';
  const rows = Math.floor((s.h - 3) / lh);
  const cycle = Math.floor(t * 1.4);
  const typed = (t * 1.4) % 1;
  for (let r = 0; r < rows; r++) {
    const li = (cycle + r) % TERM.length;
    const l = TERM[li];
    if (!l) continue;
    const last = r === rows - 1;
    const txt = last ? l.text.slice(0, Math.ceil(l.text.length * typed)) : l.text;
    c.fillStyle = l.color;
    c.fillText(txt, sx + 3, sy + 2 + r * lh);
    if (last && Math.sin(t * 9) > 0) {
      const tw = c.measureText(txt).width;
      c.fillRect(sx + 4 + tw, sy + 2 + r * lh, lh * 0.5, lh * 0.8);
    }
  }
  // scanlines
  c.fillStyle = 'rgba(0,0,0,0.18)';
  for (let yy = sy; yy < sy + s.h; yy += 2) c.fillRect(sx, yy, s.w, 0.7);
  c.restore();
  c.globalCompositeOperation = 'lighter';
  drawGlow(c, tintedGlow('#3cff9a'), sx + s.w / 2, sy + s.h / 2, s.w * 0.85, 0.16 + Math.sin(t * 7) * 0.015);
  c.globalCompositeOperation = 'source-over';
}

function officeChair(c: Ctx, p: P): void {
  const { w, h, pal, rot } = p;
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.4;
  dropShadow(c, p.k, (cc) => cc.arc(cx, cy + 3, R, 0, TAU), 8, 3, 5, 0.32);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.3;
    line(c, cx, cy + 4, cx + Math.cos(a) * R * 1.05, cy + 4 + Math.sin(a) * R * 1.05, '#2a2d34', 3);
    circle(c, cx + Math.cos(a) * R * 1.05, cy + 4 + Math.sin(a) * R * 1.05, 2.4, '#16181d');
  }
  rotFrame(c, 0, 0, w, h, rot, (lw, lh) => {
    const fab = pal.fabric;
    const ol = shade(fab, -0.6);
    const g = c.createRadialGradient(lw / 2 - R * 0.3, lh / 2 - R * 0.3, 1, lw / 2, lh / 2, R);
    g.addColorStop(0, shade(fab, 0.25));
    g.addColorStop(1, shade(fab, -0.1));
    fillRR(c, lw / 2 - R * 0.85, lh / 2 - R * 0.6, R * 1.7, R * 1.5, R * 0.45, g, ol, 2.2);
    fillRR(c, lw / 2 - R * 1.05, lh / 2 - R * 0.35, R * 0.28, R * 0.95, 3, '#2a2d34', '#111', 1.2);
    fillRR(c, lw / 2 + R * 0.77, lh / 2 - R * 0.35, R * 0.28, R * 0.95, 3, '#2a2d34', '#111', 1.2);
    c.beginPath();
    c.ellipse(lw / 2, lh / 2 - R * 0.62, R * 0.95, R * 0.42, 0, Math.PI, TAU);
    c.closePath();
    c.fillStyle = shade(fab, -0.15);
    c.fill();
    c.lineWidth = 2.2;
    c.strokeStyle = ol;
    c.stroke();
  });
}

function bookshelf(c: Ctx, p: P): void {
  const { w, h, pal, rot } = p;
  const side = rot === 90 || rot === 270;
  shadowRect(c, p, 2, 2, w - 4, h - 3, 4);
  if (side) {
    box(c, 2, 2, w - 4, h - 4, 8, pal.woodDark, shade(pal.woodDark, -0.2), 4);
    fillRR(c, 6, 6, w - 12, h - 18, 2, shade(pal.woodDark, -0.55));
    let yy = 8;
    let i = 0;
    while (yy < h - 16) {
      const bh = 3 + hash(i * 5 + w) * 3;
      const col = BOOK_COLS[i % BOOK_COLS.length] ?? '#fff';
      const bw2 = (w - 16) * (0.7 + hash(i * 3) * 0.3);
      fillRR(c, 8, yy, bw2, bh, 1, col, shade(col, -0.5), 0.8);
      yy += bh + 0.8;
      i++;
    }
    return;
  }
  const H = h * 0.74;
  box(c, 2, 2, w - 4, h - 4, H, pal.woodDark, shade(pal.woodDark, -0.15), 4);
  const fy = h - 2 - H;
  fillRR(c, 6, fy + 3, w - 12, H - 6, 2, shade(pal.woodDark, -0.62));
  const rows = Math.max(1, Math.floor((H - 6) / 20));
  const rowH = (H - 6) / rows;
  for (let r = 0; r < rows; r++) {
    const base = fy + 3 + rowH * (r + 1);
    let x = 8;
    let i = r * 17;
    while (x < w - 10) {
      const bw2 = 4 + hash(i * 3 + 1) * 4;
      const bh = rowH * (0.62 + hash(i * 7 + 2) * 0.3);
      const col = BOOK_COLS[Math.floor(hash(i * 11 + r) * BOOK_COLS.length)] ?? '#fff';
      if (x + bw2 > w - 8) break;
      if (hash(i * 13) < 0.08 && x + 10 < w - 8) {
        c.save();
        c.translate(x, base - 1);
        c.rotate(-0.35);
        fillRR(c, 0, -bh, bw2, bh, 1, col, shade(col, -0.5), 1);
        c.restore();
        x += bw2 + 5;
      } else {
        fillRR(c, x, base - bh - 1, bw2, bh, 1, col, shade(col, -0.5), 1);
        line(c, x + 1.2, base - bh + 2, x + bw2 - 1.2, base - bh + 2, 'rgba(255,255,255,0.4)', 0.8);
        x += bw2 + 0.6;
      }
      i++;
    }
    line(c, 5, base, w - 5, base, shade(pal.woodDark, 0.15), 2.6);
  }
}

function toyBox(c: Ctx, p: P): void {
  const { w, h, pal } = p;
  const H = h * 0.48;
  const body = p.theme === 'kids' ? pal.fabricB : pal.wood;
  shadowRect(c, p, 2, 4, w - 4, h - 5, 6);
  // lid propped open a little: the inside peeks out at the back
  const topY = 6;
  box(c, 2, topY, w - 4, h - topY - 2, H, shade(body, 0.05), shade(body, -0.15), 6);
  fillRR(c, 6, topY + 2, w - 12, 7, 3, '#2a1830');
  circle(c, w * 0.32, topY + 3, 5.5, pal.accent, shade(pal.accent, -0.5), 1.4);
  line(c, w * 0.32 - 5, topY + 3, w * 0.32 + 5, topY + 3, rgba('#ffffff', 0.7), 1.4);
  fillRR(c, w * 0.6, topY - 2, 12, 7, 1.5, '#e9473f', '#7a1a14', 1.2);
  circle(c, w * 0.6 + 3.5, topY - 2.5, 1.6, '#ff7a6e', '#7a1a14', 0.8);
  circle(c, w * 0.6 + 8.5, topY - 2.5, 1.6, '#ff7a6e', '#7a1a14', 0.8);
  fillRR(c, 2, 0, w - 4, 8, 4, shade(body, 0.2), shade(body, -0.55), 2);
  const fy = h - 2 - H;
  for (let i = 1; i < 3; i++) line(c, 5, fy + (H * i) / 3, w - 5, fy + (H * i) / 3, rgba(shade(body, -0.5), 0.35), 1.2);
  fillRR(c, 5, fy + H * 0.36, w - 10, H * 0.28, 2, pal.accentB, shade(pal.accentB, -0.5), 1.2);
  c.beginPath();
  starPath(c, w / 2, fy + H * 0.5, Math.min(7, H * 0.2), 0.45);
  c.fillStyle = '#fff4b8';
  c.fill();
  c.lineWidth = 1.2;
  c.strokeStyle = '#b08a1a';
  c.stroke();
}

function plant(c: Ctx, p: P): void {
  const { w, h, pal } = p;
  const s = Math.min(w, h);
  const cx = w / 2, cy = h * 0.55;
  const pr = s * 0.22;
  dropShadow(c, p.k, (cc) => cc.ellipse(cx, cy + pr * 0.9, pr * 1.3, pr * 0.7, 0, 0, TAU), 7, 3, 4, 0.34);
  const pot = p.theme === 'office' ? '#3c4a5a' : p.theme === 'kids' ? '#ff9f7a' : '#d07a4a';
  const pol = shade(pot, -0.55);
  c.beginPath();
  c.moveTo(cx - pr, cy);
  c.lineTo(cx - pr * 0.78, cy + pr * 1.25);
  c.quadraticCurveTo(cx, cy + pr * 1.45, cx + pr * 0.78, cy + pr * 1.25);
  c.lineTo(cx + pr, cy);
  c.closePath();
  const g = c.createLinearGradient(cx - pr, 0, cx + pr, 0);
  g.addColorStop(0, shade(pot, 0.15));
  g.addColorStop(1, shade(pot, -0.2));
  c.fillStyle = g;
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = pol;
  c.stroke();
  ellipse(c, cx, cy, pr, pr * 0.42, shade(pot, 0.1), pol, 2);
  ellipse(c, cx, cy + 0.5, pr * 0.8, pr * 0.3, '#4a3020');
  const greens = ['#3fa363', '#5cc27c', '#2f8a52'];
  const n = 8;
  for (let i = 0; i < n; i++) {
    const a = -Math.PI / 2 + (i - (n - 1) / 2) * 0.42 + (i % 2 ? 0.1 : -0.1);
    const len = s * (0.36 + hash(i * 7 + 3) * 0.12);
    const ex = cx + Math.cos(a) * len, ey = cy - 2 + Math.sin(a) * len * 0.8;
    const col = greens[i % 3] ?? '#3fa363';
    c.beginPath();
    c.moveTo(cx, cy - 2);
    const nx = -Math.sin(a) * len * 0.22, ny = Math.cos(a) * len * 0.18;
    c.quadraticCurveTo((cx + ex) / 2 + nx, (cy + ey) / 2 + ny, ex, ey);
    c.quadraticCurveTo((cx + ex) / 2 - nx, (cy + ey) / 2 - ny, cx, cy - 2);
    c.fillStyle = col;
    c.fill();
    c.lineWidth = 1.4;
    c.strokeStyle = shade(col, -0.5);
    c.stroke();
    line(c, cx, cy - 2, cx + (ex - cx) * 0.8, cy - 2 + (ey - cy + 2) * 0.8, rgba('#ffffff', 0.3), 0.9);
  }
  void pal;
}

function rug(c: Ctx, p: P): void {
  const { w, h, pal, theme, rot } = p;
  rotFrame(c, 2, 2, w - 4, h - 4, rot, (lw, lh) => {
    const fringe = (x: number) => {
      for (let y = 4; y < lh - 3; y += 3) line(c, x, y, x + (x < lw / 2 ? -4 : 4), y, '#efe6d2', 1.2);
    };
    switch (theme) {
      case 'laundry': {
        fillRR(c, 0, 0, lw, lh, Math.min(lw, lh) * 0.3, '#9ad3e8', '#4d8fab', 2);
        for (let x = 8; x < lw - 6; x += 7) line(c, x, 6, x, lh - 6, rgba('#ffffff', 0.35), 2.4);
        break;
      }
      case 'hallway': {
        fringe(0);
        fringe(lw);
        fillRR(c, 0, 0, lw, lh, 3, pal.fabric, shade(pal.fabric, -0.5), 2);
        c.beginPath();
        rr(c, 5, 5, lw - 10, lh - 10, 2);
        c.lineWidth = 2;
        c.strokeStyle = pal.accent;
        c.stroke();
        for (let x = 16; x < lw - 12; x += 22) {
          c.beginPath();
          c.moveTo(x, lh / 2 - 8);
          c.lineTo(x + 7, lh / 2);
          c.lineTo(x, lh / 2 + 8);
          c.lineTo(x - 7, lh / 2);
          c.closePath();
          c.fillStyle = pal.accent;
          c.fill();
          circle(c, x, lh / 2, 2, pal.fabricB);
        }
        break;
      }
      case 'kids': {
        const cols = ['#ff8fb8', '#ffd166', '#7bd88f', '#6ec6ff', '#b39cf0'];
        for (let i = 0; i < cols.length; i++) {
          const inset = i * Math.min(lw, lh) * 0.09;
          fillRR(c, inset, inset, lw - inset * 2, lh - inset * 2, Math.min(lw, lh) * 0.45 - inset, cols[i] ?? '#fff', i === 0 ? '#9a5a8a' : undefined, 2);
        }
        break;
      }
      case 'office': {
        fringe(0);
        fringe(lw);
        fillRR(c, 0, 0, lw, lh, 3, '#2b3d63', '#141d33', 2);
        c.beginPath();
        rr(c, 5, 5, lw - 10, lh - 10, 2);
        c.lineWidth = 3;
        c.strokeStyle = '#b3473a';
        c.stroke();
        c.beginPath();
        c.moveTo(lw / 2, 10);
        c.lineTo(lw - 14, lh / 2);
        c.lineTo(lw / 2, lh - 10);
        c.lineTo(14, lh / 2);
        c.closePath();
        c.fillStyle = '#9c3b31';
        c.fill();
        c.lineWidth = 1.5;
        c.strokeStyle = '#e3b04b';
        c.stroke();
        circle(c, lw / 2, lh / 2, Math.min(lw, lh) * 0.12, '#e3b04b', '#5a3a12', 1.2);
        break;
      }
      default: {
        fillRR(c, 0, 0, lw, lh, 6, '#3b3550', '#1a1626', 2);
        for (let y = 6; y < lh - 4; y += 5) line(c, 5, y, lw - 5, y, rgba('#8a7fb0', 0.35), 1.6);
      }
    }
  });
}

/** The radiator with its slatted cover; `broken` 0..1 dents the cover, then knocks it off. */
function radiatorBody(c: Ctx, x: number, y: number, w: number, h: number, broken: number, metal: string, k: number): void {
  const H = h * 0.68;
  const b = clamp(broken, 0, 1);
  dropShadow(c, k, (cc) => rr(cc, x + 2, y + 3, w - 4, h - 4, 4), 8, 4, 5, 0.32);
  // behind: the dark gap and the fins
  const fy = y + h - H;
  fillRR(c, x + 1, fy - 2, w - 2, H + 1, 3, '#140c18');
  const fins = Math.max(3, Math.floor((w - 8) / 7));
  const fw = (w - 8) / fins;
  for (let i = 0; i < fins; i++) {
    const fx = x + 4 + i * fw;
    const g = c.createLinearGradient(fx, 0, fx + fw, 0);
    g.addColorStop(0, shade(metal, 0.3));
    g.addColorStop(1, shade(metal, -0.25));
    fillRR(c, fx + 0.8, fy + 2, fw - 1.6, H - 6, 2.5, g, shade(metal, -0.55), 1.1);
  }
  fillRR(c, x + 3, y + 3, w - 6, h - H - 3, 3, shade(metal, 0.2), shade(metal, -0.5), 1.4);
  if (b >= 1) {
    // the cover lies on the floor, the gap behind is open
    c.save();
    c.translate(x + w * 0.5, y + h + 6);
    c.rotate(0.12);
    fillRR(c, -w * 0.45, -5, w * 0.9, 10, 2, '#efe9df', '#6e675d', 1.6);
    for (let i = -3; i <= 3; i++) line(c, i * (w * 0.1), -4, i * (w * 0.1) + 2, 4, '#8f877b', 1);
    c.restore();
    c.globalCompositeOperation = 'lighter';
    drawGlow(c, tintedGlow('#ff7ab0'), x + w / 2, fy + H / 2, Math.min(w, H) * 0.7, 0.25);
    c.globalCompositeOperation = 'source-over';
    return;
  }
  // the cover: a painted panel with vertical slats
  c.save();
  const tilt = b > 0.6 ? (b - 0.6) * 0.5 : 0;
  c.translate(x + w, y + h);
  c.rotate(tilt);
  c.translate(-x - w, -y - h);
  const cov = '#f4efe6';
  const col = shade(cov, -0.55);
  fillRR(c, x, y, w, h - H + 4, 4, '#fbf8f2', col, 2.2);
  fillRR(c, x, fy, w, H, 3, cov, col, 2.2);
  const slats = Math.max(3, Math.floor((w - 10) / 6));
  for (let i = 0; i < slats; i++) {
    const sx = x + 6 + (i * (w - 12)) / (slats - 1);
    line(c, sx, fy + 5, sx, y + h - 5, rgba(col, 0.45), 2.2);
  }
  if (b > 0.2) {
    const dg = c.createRadialGradient(x + w * 0.35, fy + H * 0.5, 1, x + w * 0.35, fy + H * 0.5, H * 0.45);
    dg.addColorStop(0, 'rgba(60,40,30,0.4)');
    dg.addColorStop(1, 'rgba(60,40,30,0)');
    c.fillStyle = dg;
    c.fillRect(x, fy, w, H);
  }
  if (b > 0.45) {
    c.beginPath();
    c.moveTo(x + w * 0.62, fy + 2);
    c.lineTo(x + w * 0.56, fy + H * 0.35);
    c.lineTo(x + w * 0.66, fy + H * 0.55);
    c.lineTo(x + w * 0.58, y + h - 3);
    c.lineWidth = 1.8;
    c.strokeStyle = '#4a3a2a';
    c.stroke();
    const dg = c.createRadialGradient(x + w * 0.7, fy + H * 0.6, 1, x + w * 0.7, fy + H * 0.6, H * 0.4);
    dg.addColorStop(0, 'rgba(60,40,30,0.45)');
    dg.addColorStop(1, 'rgba(60,40,30,0)');
    c.fillStyle = dg;
    c.fillRect(x, fy, w, H);
  }
  c.restore();
}

function radiator(c: Ctx, p: P): void {
  radiatorBody(c, 0, 0, p.w, p.h, 0, p.pal.metal, p.k);
}

function shoeRack(c: Ctx, p: P): void {
  const { w, h, pal } = p;
  const H = h * 0.56;
  shadowRect(c, p, 2, 2, w - 4, h - 3, 4);
  box(c, 2, 2, w - 4, h - 4, H, pal.wood, shade(pal.wood, -0.2), 4);
  const fy = h - 2 - H;
  fillRR(c, 6, fy + 3, w - 12, H - 6, 2, shade(pal.wood, -0.62));
  // shoes from the front on the lower shelf
  const n = Math.max(1, Math.floor((w - 12) / 26));
  const cols = [pal.fabricB, '#e9ecef', pal.accentB, '#c0563f'];
  for (let i = 0; i < n; i++) {
    const sx = 8 + i * ((w - 16) / n);
    const col = cols[i % cols.length] ?? '#fff';
    for (const d of [0, 10]) {
      c.beginPath();
      c.moveTo(sx + d, h - 6);
      c.lineTo(sx + d, h - 6 - H * 0.42);
      c.quadraticCurveTo(sx + d + 4, h - 6 - H * 0.5, sx + d + 8, h - 6 - H * 0.36);
      c.lineTo(sx + d + 9, h - 6);
      c.closePath();
      c.fillStyle = col;
      c.fill();
      c.lineWidth = 1.3;
      c.strokeStyle = shade(col, -0.55);
      c.stroke();
      line(c, sx + d, h - 7.5, sx + d + 9, h - 7.5, '#ffffff', 1.6);
    }
  }
  // sneakers on top, seen from above
  const ty = (h - 4 - H) / 2 + 2;
  for (const d of [-7, 7]) {
    ellipse(c, w * 0.35 + d, ty, 5, Math.min(9, (h - H) * 0.32), '#f2f4f7', '#59606e', 1.4);
    line(c, w * 0.35 + d - 2, ty - 2, w * 0.35 + d + 2, ty - 2, '#59606e', 1);
    line(c, w * 0.35 + d - 2, ty + 1, w * 0.35 + d + 2, ty + 1, '#59606e', 1);
  }
  // the lonely sock: a single, odd, striped sock hanging off the edge
  c.save();
  c.translate(w - 12, fy - 1);
  c.rotate(0.15);
  fillRR(c, -3.5, 0, 7, 15, 3.5, '#b7c4d6', '#465670', 1.3);
  line(c, -3, 5, 3, 5, '#e2585a', 1.4);
  line(c, -3, 9, 3, 9, '#e2585a', 1.4);
  c.restore();
}

function ironingBoard(c: Ctx, p: P): void {
  const { w, h, pal, rot } = p;
  rotFrame(c, 0, 0, w, h, rot, (lw, lh) => {
    const bh = lh * 0.62, by = (lh - bh) / 2;
    const path = (cc: Ctx) => {
      cc.moveTo(6, by + 4);
      cc.lineTo(lw * 0.7, by);
      cc.quadraticCurveTo(lw - 2, by + bh * 0.1, lw - 2, by + bh / 2);
      cc.quadraticCurveTo(lw - 2, by + bh * 0.9, lw * 0.7, by + bh);
      cc.lineTo(6, by + bh - 4);
      cc.quadraticCurveTo(2, by + bh / 2, 6, by + 4);
      cc.closePath();
    };
    dropShadow(c, p.k, path, 8, 6, 10, 0.3);
    // legs (an X under the board)
    line(c, lw * 0.25, by + bh + 6, lw * 0.6, by - 4, '#5d6470', 2.2);
    line(c, lw * 0.25, by - 4, lw * 0.6, by + bh + 6, '#5d6470', 2.2);
    c.beginPath();
    path(c);
    c.fillStyle = mix(pal.fabricB, '#ffffff', 0.45);
    c.fill();
    c.save();
    c.clip();
    for (let i = 0; i < 10; i++) {
      const fx = 10 + hash(i * 3 + 7) * (lw - 20), fy = by + 4 + hash(i * 5 + 9) * (bh - 8);
      circle(c, fx, fy, 2.2, rgba(pal.fabric, 0.7));
      circle(c, fx, fy, 0.9, '#ffffff');
    }
    c.restore();
    c.beginPath();
    path(c);
    c.lineWidth = 2.2;
    c.strokeStyle = shade(pal.fabricB, -0.5);
    c.stroke();
    // the iron
    const ix = lw * 0.62, iy = lh / 2;
    c.beginPath();
    c.moveTo(ix - 11, iy - 6);
    c.lineTo(ix + 5, iy - 6);
    c.quadraticCurveTo(ix + 14, iy, ix + 5, iy + 6);
    c.lineTo(ix - 11, iy + 6);
    c.closePath();
    c.fillStyle = '#5ad1c9';
    c.fill();
    c.lineWidth = 1.8;
    c.strokeStyle = '#1f5f5a';
    c.stroke();
    fillRR(c, ix - 8, iy - 2, 11, 4, 2, '#2c3e50');
    circle(c, ix - 6, iy - 3.5, 1, '#ff6b6b');
  });
}

function pizzaBox(c: Ctx, p: P): void {
  const { w, h } = p;
  const H = 7;
  const s = Math.min(w, h) - 6;
  const x = (w - s) / 2, y = (h - s) / 2;
  shadowRect(c, p, x, y, s, s, 3);
  box(c, x, y, s, s, H, '#e0ac6a', '#c88f4c', 3);
  const cx = x + s / 2, cy = y + (s - H) / 2;
  const r = (s - H) * 0.28;
  circle(c, cx, cy, r + 3, '#ffffff');
  circle(c, cx, cy, r + 3, undefined, '#c0392b', 2);
  // a slice logo
  c.beginPath();
  c.moveTo(cx, cy + r * 0.85);
  c.lineTo(cx - r * 0.75, cy - r * 0.55);
  c.quadraticCurveTo(cx, cy - r * 0.95, cx + r * 0.75, cy - r * 0.55);
  c.closePath();
  c.fillStyle = '#f7c548';
  c.fill();
  c.lineWidth = 1.4;
  c.strokeStyle = '#a55a12';
  c.stroke();
  circle(c, cx - 2, cy - 2, 2.2, '#c0392b');
  circle(c, cx + 3, cy + 2, 1.8, '#c0392b');
  // a grease spot, hand-written size
  ellipse(c, x + s * 0.78, y + s * 0.22, 4, 3, 'rgba(140,80,20,0.35)');
  c.font = '700 8px Fredoka, system-ui, sans-serif';
  c.fillStyle = '#7a3f12';
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  c.fillText('16"', x + 5, y + s - H - 4);
  for (let i = 1; i < 6; i++) line(c, x + (s * i) / 6, y + s - H + 1.5, x + (s * i) / 6, y + s - 1.5, 'rgba(120,70,20,0.35)', 1);
}

function duvetBooth(c: Ctx, p: P): void {
  const { w, h, pal } = p;
  const fab = p.theme === 'kids' ? pal.fabricB : pal.fabric;
  const ol = shade(fab, -0.55);
  const blob = (cc: Ctx) => {
    cc.moveTo(4, h - 8);
    cc.bezierCurveTo(-2, h * 0.5, 4, h * 0.1, w * 0.3, 4);
    cc.bezierCurveTo(w * 0.42, -1, w * 0.58, -1, w * 0.7, 4);
    cc.bezierCurveTo(w - 4, h * 0.1, w + 2, h * 0.5, w - 4, h - 8);
    cc.quadraticCurveTo(w * 0.75, h - 2, w / 2, h - 4);
    cc.quadraticCurveTo(w * 0.25, h - 2, 4, h - 8);
    cc.closePath();
  };
  dropShadow(c, p.k, blob, 10, 4, 5, 0.34);
  c.beginPath();
  blob(c);
  const g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, shade(fab, 0.22));
  g.addColorStop(1, shade(fab, -0.15));
  c.fillStyle = g;
  c.fill();
  c.save();
  c.clip();
  for (let i = 0; i < 8; i++) {
    c.beginPath();
    heartPath(c, 8 + hash(i * 7 + 1) * (w - 16), 8 + hash(i * 3 + 5) * (h - 20), 6);
    c.fillStyle = rgba('#ffffff', 0.35);
    c.fill();
  }
  for (let i = 1; i < 4; i++) {
    c.beginPath();
    c.moveTo((w * i) / 4, 6);
    c.quadraticCurveTo((w * i) / 4 + (i - 2) * 6, h * 0.5, (w * i) / 4 + (i - 2) * 9, h - 6);
    c.lineWidth = 2;
    c.strokeStyle = rgba(ol, 0.22);
    c.stroke();
  }
  // the chair back making a bump
  ellipse(c, w / 2, h * 0.25, w * 0.22, h * 0.12, rgba('#ffffff', 0.18));
  c.restore();
  c.beginPath();
  blob(c);
  c.lineWidth = 2.4;
  c.strokeStyle = ol;
  c.stroke();
  // the opening at the front with the mic peeking out
  if (p.hide) {
    c.beginPath();
    c.ellipse(w / 2, h - 7, w * 0.26, 6, 0, Math.PI, TAU);
    c.closePath();
    c.fillStyle = 'rgba(10,5,18,0.92)';
    c.fill();
  }
  line(c, w * 0.62, h - 5, w * 0.62, h - 18, '#2b2f38', 2);
  c.save();
  c.translate(w * 0.62, h - 22);
  c.rotate(-0.4);
  fillRR(c, -3, -1, 6, 11, 2.5, '#2b2f38', '#0e1014', 1.2);
  ellipse(c, 0, -2, 4.6, 5.2, '#c9d0da', '#4a5260', 1.4);
  for (let i = -2; i <= 2; i++) line(c, -3.6, -2 + i * 1.6, 3.6, -2 + i * 1.6, 'rgba(70,80,96,0.6)', 0.7);
  c.restore();
  c.beginPath();
  c.moveTo(w * 0.62, h - 5);
  c.bezierCurveTo(w * 0.7, h + 2, w * 0.9, h - 2, w + 4, h + 3);
  c.lineWidth = 1.6;
  c.strokeStyle = '#1b1e25';
  c.stroke();
}

function lamp(c: Ctx, p: P): void {
  const { w, h } = p;
  const cx = w / 2;
  const by = h * 0.82, sy = h * 0.3;
  const sr = Math.min(w, h) * 0.3;
  dropShadow(c, p.k, (cc) => cc.ellipse(cx, by, sr * 0.7, sr * 0.3, 0, 0, TAU), 6, 3, 3, 0.4);
  ellipse(c, cx, by, sr * 0.62, sr * 0.26, '#3a3530', '#14110f', 1.6);
  ellipse(c, cx - 2, by - 1, sr * 0.3, sr * 0.1, 'rgba(255,255,255,0.25)');
  line(c, cx, by - 1, cx, sy + sr * 0.5, '#2b2723', 3);
  line(c, cx - 0.8, by - 2, cx - 0.8, sy + sr * 0.6, 'rgba(255,255,255,0.3)', 0.8);
  // shade: a truncated cone, lit from inside
  c.beginPath();
  c.moveTo(cx - sr * 0.62, sy - sr * 0.45);
  c.lineTo(cx + sr * 0.62, sy - sr * 0.45);
  c.lineTo(cx + sr, sy + sr * 0.55);
  c.lineTo(cx - sr, sy + sr * 0.55);
  c.closePath();
  const g = c.createLinearGradient(cx - sr, 0, cx + sr, 0);
  g.addColorStop(0, '#fff3cf');
  g.addColorStop(0.5, '#ffe2a0');
  g.addColorStop(1, '#e8b56a');
  c.fillStyle = g;
  c.fill();
  c.lineWidth = 2.2;
  c.strokeStyle = '#8a5a26';
  c.stroke();
  ellipse(c, cx, sy - sr * 0.45, sr * 0.62, sr * 0.18, '#fffbe8', '#8a5a26', 1.6);
  ellipse(c, cx, sy - sr * 0.45, sr * 0.3, sr * 0.09, '#ffffff');
  ellipse(c, cx, sy + sr * 0.55, sr, sr * 0.22, undefined, '#8a5a26', 1.6);
}

function animLamp(c: Ctx, x: number, y: number, w: number, h: number, t: number): void {
  const cx = x + w / 2, sy = y + h * 0.3;
  const sr = Math.min(w, h) * 0.3;
  const fl = 0.92 + Math.sin(t * 11) * 0.03 + Math.sin(t * 23) * 0.02;
  c.globalCompositeOperation = 'lighter';
  drawGlow(c, tintedGlow('#ffcf7a'), cx, sy, sr * 3.2, 0.4 * fl);
  drawGlow(c, glowSprite(), cx, sy - sr * 0.45, sr * 0.9, 0.5 * fl);
  c.globalCompositeOperation = 'source-over';
}

function animPizza(c: Ctx, x: number, y: number, w: number, h: number, t: number): void {
  const img = glowSprite();
  for (let i = 0; i < 2; i++) {
    const ph = (t * 0.45 + i * 0.5) % 1;
    drawGlow(c, img, x + w * (0.35 + i * 0.3) + Math.sin(ph * 6 + i) * 3, y + h * 0.3 - ph * 22, 5 + ph * 7, (1 - ph) * ph * 1.2);
  }
}

function animBooth(c: Ctx, x: number, y: number, w: number, h: number, t: number): void {
  const on = Math.sin(t * Math.PI * 1.6) > -0.2;
  const rx = x + w * 0.18, ry = y + h * 0.62;
  fillRR(c, rx - 10, ry - 5, 21, 10, 3, 'rgba(20,14,26,0.85)');
  circle(c, rx - 5, ry, 2.4, on ? '#ff3b4f' : '#5a1a24');
  c.font = '700 6px Fredoka, system-ui, sans-serif';
  c.textAlign = 'left';
  c.textBaseline = 'middle';
  c.fillStyle = '#ffffff';
  c.fillText('REC', rx - 1.5, ry + 0.4);
  if (on) {
    c.globalCompositeOperation = 'lighter';
    drawGlow(c, tintedGlow('#ff3b4f'), rx - 5, ry, 9, 0.6);
    c.globalCompositeOperation = 'source-over';
  }
}

function animRadiator(c: Ctx, x: number, y: number, w: number, _h: number, t: number): void {
  c.lineWidth = 1.2;
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.6 + i / 3) % 1;
    const bx = x + w * (0.25 + i * 0.25);
    c.beginPath();
    for (let k = 0; k <= 6; k++) {
      const yy = y - 2 - k * 2.6 - ph * 8;
      const xx = bx + Math.sin(k * 1.3 + t * 4 + i) * 1.6;
      if (k === 0) c.moveTo(xx, yy);
      else c.lineTo(xx, yy);
    }
    c.strokeStyle = `rgba(255,200,150,${(Math.sin(ph * Math.PI) * 0.35).toFixed(3)})`;
    c.stroke();
  }
}

// ───────────────────────────── the door

/** The exit door, `open` 0 (closed) .. 1 (swung open, light spilling in). */
export function drawDoor(c: Ctx, f: Furniture, open: number, theme: RoomTheme = 'hallway'): void {
  const pal = palette(theme);
  const x = ROOM_X + f.x * TILE, y = ROOM_Y + f.y * TILE, w = f.w * TILE, h = f.h * TILE;
  const rot = f.rot ?? 0;
  const o = clamp(open, 0, 1);
  const wood = mix(pal.wood, '#c98f5a', 0.4);
  const ol = shade(wood, -0.6);
  if (rot === 90 || rot === 270) {
    // a door in a side wall, seen from above
    const hingeTop = rot === 90;
    fillRR(c, x + 2, y, w - 4, h, 3, '#1a1220');
    c.globalCompositeOperation = 'lighter';
    if (o > 0) drawGlow(c, tintedGlow('#ffd890'), x + w / 2, y + h / 2, h * 0.9, o * 0.5);
    c.globalCompositeOperation = 'source-over';
    const hx = x + w / 2, hy = hingeTop ? y + 3 : y + h - 3;
    const a = (hingeTop ? Math.PI / 2 : -Math.PI / 2) + (rot === 90 ? -1 : 1) * o * Math.PI * 0.5 * (hingeTop ? -1 : 1);
    c.save();
    c.translate(hx, hy);
    c.rotate(a);
    fillRR(c, 0, -3.5, h - 6, 7, 2, wood, ol, 2);
    circle(c, h - 12, 0, 2, '#e8c15a', '#7a5a1a', 1);
    c.restore();
    return;
  }
  // a door in a front-facing wall
  const fx = x + 4, fw = w - 8, fy = y + 2, fh = h - 2;
  fillRR(c, x, y, w, h, 3, shade(wood, -0.3), ol, 2);
  const og = c.createLinearGradient(0, fy, 0, fy + fh);
  og.addColorStop(0, '#ffe6a8');
  og.addColorStop(1, '#ffb85c');
  fillRR(c, fx, fy + 2, fw, fh - 2, 2, o > 0 ? og : '#1a1220');
  if (o > 0) {
    c.globalCompositeOperation = 'lighter';
    drawGlow(c, tintedGlow('#ffd890'), x + w / 2, y + h, w * 1.1, o * 0.55);
    c.globalCompositeOperation = 'source-over';
  }
  const a = o * 1.35;
  const vis = Math.cos(a);
  const grow = 1 + Math.sin(a) * 0.14;
  const lw = fw * vis;
  c.beginPath();
  c.moveTo(fx, fy + 2);
  c.lineTo(fx + lw, fy + 2 - (grow - 1) * fh * 0.3);
  c.lineTo(fx + lw, fy + fh + (grow - 1) * fh * 0.25);
  c.lineTo(fx, fy + fh);
  c.closePath();
  const dg = c.createLinearGradient(fx, 0, fx + Math.max(1, lw), 0);
  dg.addColorStop(0, shade(wood, 0.12 - o * 0.25));
  dg.addColorStop(1, shade(wood, -0.08 - o * 0.3));
  c.fillStyle = dg;
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = ol;
  c.stroke();
  if (lw > 6) {
    const px = fx + lw * 0.18, pw = lw * 0.64;
    c.beginPath();
    rr(c, px, fy + fh * 0.14, pw, fh * 0.3, 2);
    rr(c, px, fy + fh * 0.52, pw, fh * 0.36, 2);
    c.lineWidth = 1.4;
    c.strokeStyle = rgba(ol, 0.5);
    c.stroke();
    circle(c, fx + lw - Math.max(3, lw * 0.14), fy + fh * 0.5, Math.max(1, 2.4 * vis + 0.6), '#f0c75e', '#7a5a1a', 1);
  }
}

// ───────────────────────────── registry

type Piece = (c: Ctx, p: P) => void;
type Anim = (c: Ctx, x: number, y: number, w: number, h: number, t: number) => void;

const PIECES: Record<Exclude<FurnitureKind, 'door'>, Piece> = {
  'washer-idle': (c, p) => washerIdle(c, p, false),
  'dryer-idle': (c, p) => washerIdle(c, p, true),
  'laundry-basket': laundryBasket,
  shelf,
  cabinet,
  bed,
  couch,
  desk,
  'office-chair': officeChair,
  bookshelf,
  'toy-box': toyBox,
  plant,
  rug,
  radiator,
  'shoe-rack': shoeRack,
  'ironing-board': ironingBoard,
  'monitor-desk': monitorDesk,
  'pizza-box': pizzaBox,
  'duvet-booth': duvetBooth,
  lamp,
};

const ANIMS: Partial<Record<FurnitureKind, Anim>> = {
  'monitor-desk': animMonitor,
  lamp: animLamp,
  'pizza-box': animPizza,
  'duvet-booth': animBooth,
  radiator: animRadiator,
};

export const FURNITURE_KINDS = Object.keys(PIECES).concat('door') as FurnitureKind[];

/** One piece of furniture: a cached static sprite plus a cheap animated overlay where it has one. */
export function drawFurniture(c: Ctx, f: Furniture, theme: RoomTheme, t: number): void {
  if (f.kind === 'door') {
    drawDoor(c, f, 0, theme);
    return;
  }
  const x = ROOM_X + f.x * TILE, y = ROOM_Y + f.y * TILE, w = f.w * TILE, h = f.h * TILE;
  const rot = (f.rot ?? 0) as Rot;
  const piece = PIECES[f.kind];
  if (!piece) return;
  const pal = palette(theme);
  const key = `f|${f.kind}|${theme}|${f.w}x${f.h}|${rot}|${f.hideable ? 1 : 0}`;
  const s = sprite(key, ctxScale(c), -PAD, -PAD, w + PAD * 2, h + PAD * 2, (cc, k) =>
    piece(cc, { w, h, rot, pal, k, hide: f.hideable, theme }),
  );
  blit(c, s, x, y);
  const anim = ANIMS[f.kind];
  if (anim) anim(c, x, y, w, h, t);
}

/** The radiator for the finale, in design px; `broken` 0..1 (each boss hit adds a third; 1 = cover off). */
export function drawRadiator(c: Ctx, r: Rect, broken: number): void {
  const b = clamp(broken, 0, 1);
  const key = `rad|${r.w}x${r.h}|${Math.round(b * 12)}`;
  const s = sprite(key, ctxScale(c), -PAD, -PAD, r.w + PAD * 2, r.h + PAD * 2 + 10, (cc, k) => radiatorBody(cc, 0, 0, r.w, r.h, b, '#dfe3e8', k));
  blit(c, s, r.x, r.y);
}
