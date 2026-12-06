import type { RoomTheme } from '../contracts';
import { COLS, ROOM_X, ROOM_Y, ROWS, TILE } from '../contracts';
import { mix, rgba, shade } from './color';
import { type ThemePalette, palette } from './palette';
import { type Ctx, TAU, blit, circle, ctxScale, drawGlow, ellipse, fillRR, hash2, heartPath, line, rr, sprite, starPath, tintedGlow } from './util';

const W = COLS * TILE;
const H = ROWS * TILE;
const FACE = 22; // height of a wall's front face

const isWall = (walls: boolean[][], c: number, r: number): boolean => {
  if (r < 0 || r >= walls.length) return true;
  const row = walls[r];
  if (!row || c < 0 || c >= row.length) return true;
  return row[c] === true;
};

const wallKeys = new WeakMap<boolean[][], string>();
/** Cache key for a walls grid: computed once per array identity. */
export function wallsKey(walls: boolean[][]): string {
  let k = wallKeys.get(walls);
  if (k === undefined) {
    k = walls.map((r) => r.map((b) => (b ? '1' : '0')).join('')).join('/');
    wallKeys.set(walls, k);
  }
  return k;
}

function clipFloor(c: Ctx, walls: boolean[][]): void {
  c.beginPath();
  for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) if (!isWall(walls, q, r)) c.rect(q * TILE, r * TILE, TILE, TILE);
  c.clip();
}

// ───────────────────────────── floors

function floorLaundry(c: Ctx, p: ThemePalette): void {
  const s = TILE / 2;
  for (let r = 0; r < H / s; r++) {
    for (let q = 0; q < W / s; q++) {
      const v = hash2(q, r);
      c.fillStyle = (q + r) % 2 ? p.floorA : mix(p.floorA, p.floorB, 0.6 + v * 0.4);
      c.fillRect(q * s, r * s, s, s);
      c.fillStyle = 'rgba(255,255,255,0.22)';
      c.fillRect(q * s + 2, r * s + 2, s * 0.45, 2);
    }
  }
  c.strokeStyle = p.floorLine;
  c.lineWidth = 1.4;
  c.beginPath();
  for (let x = 0; x <= W; x += s) {
    c.moveTo(x, 0);
    c.lineTo(x, H);
  }
  for (let y = 0; y <= H; y += s) {
    c.moveTo(0, y);
    c.lineTo(W, y);
  }
  c.stroke();
}

function planks(c: Ctx, p: ThemePalette, ph: number, grain: number): void {
  for (let r = 0; r * ph < H; r++) {
    let x = -hash2(r, 7) * 120;
    let i = 0;
    while (x < W) {
      const len = 90 + hash2(r, i) * 110;
      const v = hash2(i * 3, r * 5);
      c.fillStyle = mix(p.floorA, p.floorB, v);
      c.fillRect(x, r * ph, len, ph);
      c.strokeStyle = rgba(p.floorLine, 0.25 * grain);
      c.lineWidth = 1;
      c.beginPath();
      for (let g = 0; g < 2; g++) {
        const gy = r * ph + ph * (0.3 + g * 0.4) + (hash2(i, g + r) - 0.5) * 3;
        c.moveTo(x + 6, gy);
        c.bezierCurveTo(x + len * 0.3, gy - 1.5, x + len * 0.6, gy + 1.5, x + len - 6, gy);
      }
      c.stroke();
      if (hash2(i + 9, r) < 0.18) ellipse(c, x + len * 0.6, r * ph + ph / 2, 3, 1.6, rgba(p.floorLine, 0.4 * grain));
      c.fillStyle = rgba(p.floorLine, 0.9);
      c.fillRect(x, r * ph, 1.6, ph);
      x += len;
      i++;
    }
    c.fillStyle = 'rgba(255,255,255,0.1)';
    c.fillRect(0, r * ph + 1, W, 1.2);
    c.fillStyle = rgba(p.floorLine, 0.95);
    c.fillRect(0, r * ph + ph - 1.4, W, 1.4);
  }
}

function runner(c: Ctx, p: ThemePalette): void {
  const y = H / 2 - TILE * 1.1, h = TILE * 2.2, x = TILE * 1.3, w = W - TILE * 2.6;
  fillRR(c, x + 2, y + 3, w, h, 4, 'rgba(40,15,5,0.25)');
  for (const ex of [x, x + w]) for (let fy = y + 4; fy < y + h - 3; fy += 3.2) line(c, ex, fy, ex + (ex === x ? -5 : 5), fy, '#f1e3c4', 1.3);
  fillRR(c, x, y, w, h, 4, p.fabric, shade(p.fabric, -0.5), 2);
  c.beginPath();
  rr(c, x + 7, y + 7, w - 14, h - 14, 3);
  c.lineWidth = 3;
  c.strokeStyle = p.accent;
  c.stroke();
  c.beginPath();
  rr(c, x + 12, y + 12, w - 24, h - 24, 2);
  c.lineWidth = 1.2;
  c.strokeStyle = rgba(p.accent, 0.6);
  c.stroke();
  for (let cx = x + 40; cx < x + w - 30; cx += 52) {
    c.beginPath();
    c.moveTo(cx, y + h / 2 - 22);
    c.lineTo(cx + 18, y + h / 2);
    c.lineTo(cx, y + h / 2 + 22);
    c.lineTo(cx - 18, y + h / 2);
    c.closePath();
    c.fillStyle = shade(p.fabric, -0.2);
    c.fill();
    c.lineWidth = 2;
    c.strokeStyle = p.accent;
    c.stroke();
    circle(c, cx, y + h / 2, 5, p.fabricB, p.accent, 1.5);
    circle(c, cx + 26, y + h / 2, 2.2, p.accent);
  }
}

function floorKids(c: Ctx, p: ThemePalette): void {
  c.fillStyle = p.floorA;
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 2600; i++) {
    const x = hash2(i, 1) * W, y = hash2(i, 2) * H;
    c.fillStyle = hash2(i, 3) < 0.5 ? rgba(p.floorB, 0.9) : rgba('#ffffff', 0.18);
    c.fillRect(x, y, 2, 2);
  }
  // soft seams of carpet tiles
  c.strokeStyle = rgba(p.floorLine, 0.35);
  c.lineWidth = 1;
  c.beginPath();
  for (let x = 0; x <= W; x += TILE * 3) {
    c.moveTo(x, 0);
    c.lineTo(x, H);
  }
  for (let y = 0; y <= H; y += TILE * 3) {
    c.moveTo(0, y);
    c.lineTo(W, y);
  }
  c.stroke();
  // crayon doodles
  const cols = ['#ff7aa8', '#ffb347', '#5bc0eb', '#7bd88f', '#ffffff'];
  for (let i = 0; i < 22; i++) {
    const x = 70 + hash2(i, 11) * (W - 140), y = 70 + hash2(i, 12) * (H - 140);
    const col = cols[i % cols.length] ?? '#fff';
    c.save();
    c.translate(x, y);
    c.rotate((hash2(i, 13) - 0.5) * 0.8);
    c.globalAlpha = 0.55;
    c.lineWidth = 2.2;
    c.strokeStyle = col;
    c.beginPath();
    switch (i % 5) {
      case 0:
        starPath(c, 0, 0, 9, 0.45);
        break;
      case 1:
        heartPath(c, 0, 0, 14);
        break;
      case 2:
        c.arc(0, 0, 6, 0, TAU);
        for (let k = 0; k < 8; k++) {
          const a = (k / 8) * TAU;
          c.moveTo(Math.cos(a) * 9, Math.sin(a) * 9);
          c.lineTo(Math.cos(a) * 13, Math.sin(a) * 13);
        }
        break;
      case 3:
        c.moveTo(-14, 0);
        for (let k = 1; k <= 7; k++) c.lineTo(-14 + k * 4, k % 2 ? -5 : 5);
        break;
      default:
        c.moveTo(-10, 6);
        c.quadraticCurveTo(0, -12, 10, 6);
        c.moveTo(-6, 6);
        c.quadraticCurveTo(0, -4, 6, 6);
    }
    c.stroke();
    c.restore();
  }
  c.globalAlpha = 1;
}

function floorSpin(c: Ctx, p: ThemePalette): void {
  for (let r = 0; r < ROWS; r++) {
    for (let q = 0; q < COLS; q++) {
      const v = hash2(q * 3, r * 7);
      const g = c.createLinearGradient(q * TILE, r * TILE, q * TILE + TILE, r * TILE + TILE);
      g.addColorStop(0, mix(p.floorA, '#4a6a86', 0.15 + v * 0.1));
      g.addColorStop(1, mix(p.floorB, p.floorLine, 0.2 * v));
      c.fillStyle = g;
      c.fillRect(q * TILE, r * TILE, TILE, TILE);
      c.fillStyle = 'rgba(180,220,255,0.08)';
      c.fillRect(q * TILE + 3, r * TILE + 3, TILE * 0.5, 2);
    }
  }
  c.strokeStyle = p.floorLine;
  c.lineWidth = 2;
  c.beginPath();
  for (let x = 0; x <= W; x += TILE) {
    c.moveTo(x, 0);
    c.lineTo(x, H);
  }
  for (let y = 0; y <= H; y += TILE) {
    c.moveTo(0, y);
    c.lineTo(W, y);
  }
  c.stroke();
  // reflections of a moonlit window: long diagonal soft bands
  c.save();
  c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 3; i++) {
    const x0 = 160 + i * 380;
    const g = c.createLinearGradient(x0, 0, x0 + 160, 0);
    g.addColorStop(0, 'rgba(120,190,255,0)');
    g.addColorStop(0.5, 'rgba(120,190,255,0.07)');
    g.addColorStop(1, 'rgba(120,190,255,0)');
    c.fillStyle = g;
    c.beginPath();
    c.moveTo(x0, 0);
    c.lineTo(x0 + 120, 0);
    c.lineTo(x0 + 340, H);
    c.lineTo(x0 + 220, H);
    c.closePath();
    c.fill();
  }
  c.restore();
  // wet patches
  for (let i = 0; i < 9; i++) {
    const x = 100 + hash2(i, 31) * (W - 200), y = 90 + hash2(i, 32) * (H - 180);
    const rx = 26 + hash2(i, 33) * 40, ry = rx * 0.45;
    const g = c.createRadialGradient(x, y, 1, x, y, rx);
    g.addColorStop(0, 'rgba(150,210,255,0.18)');
    g.addColorStop(1, 'rgba(150,210,255,0)');
    c.fillStyle = g;
    c.beginPath();
    c.ellipse(x, y, rx, ry, 0, 0, TAU);
    c.fill();
  }
}

// ───────────────────────────── walls

function facePattern(c: Ctx, theme: RoomTheme, p: ThemePalette, x: number, y: number): void {
  const fg = c.createLinearGradient(0, y, 0, y + FACE);
  fg.addColorStop(0, shade(p.wallFace, 0.08));
  fg.addColorStop(1, shade(p.wallFace, -0.12));
  c.fillStyle = fg;
  c.fillRect(x, y, TILE, FACE);
  c.save();
  c.beginPath();
  c.rect(x, y, TILE, FACE - 5);
  c.clip();
  switch (theme) {
    case 'laundry':
    case 'spin': {
      c.strokeStyle = rgba(theme === 'spin' ? '#9fd0ff' : '#ffffff', theme === 'spin' ? 0.18 : 0.55);
      c.lineWidth = 1;
      c.beginPath();
      for (let xx = x; xx <= x + TILE; xx += 8) {
        c.moveTo(xx, y);
        c.lineTo(xx, y + FACE);
      }
      for (let yy = y + 4; yy < y + FACE; yy += 6) {
        c.moveTo(x, yy);
        c.lineTo(x + TILE, yy);
      }
      c.stroke();
      if (theme === 'spin') line(c, x + 4, y + 3, x + 14, y + 3, 'rgba(160,220,255,0.35)', 1.2);
      break;
    }
    case 'hallway':
      c.fillStyle = rgba(p.wallPattern, 0.9);
      for (let xx = x + 2; xx < x + TILE; xx += 8) c.fillRect(xx, y, 3, FACE * 0.45);
      fillRR(c, x, y + FACE * 0.45, TILE, FACE, 0, shade(p.skirting, 0.35));
      for (let xx = x + 6; xx < x + TILE; xx += 12) line(c, xx, y + FACE * 0.5, xx, y + FACE, rgba(p.skirting, 0.7), 1);
      line(c, x, y + FACE * 0.45, x + TILE, y + FACE * 0.45, shade(p.skirting, -0.2), 1.6);
      break;
    case 'kids':
      c.fillStyle = rgba('#ffffff', 0.5);
      c.fillRect(x, y + FACE * 0.55, TILE, 3);
      for (let i = 0; i < 2; i++) {
        c.beginPath();
        starPath(c, x + 12 + i * 24, y + 5, 3, 0.45);
        c.fillStyle = i ? '#ff9fc4' : '#7fc8ff';
        c.fill();
      }
      break;
    case 'office':
      c.beginPath();
      rr(c, x + 4, y + 3, TILE - 8, FACE - 10, 1.5);
      c.lineWidth = 1.2;
      c.strokeStyle = rgba('#ffffff', 0.12);
      c.stroke();
      break;
  }
  c.restore();
  c.fillStyle = p.skirting;
  c.fillRect(x, y + FACE - 5, TILE, 5);
  c.fillStyle = rgba('#000000', 0.22);
  c.fillRect(x, y + FACE - 1.2, TILE, 1.2);
}

function paintWalls(c: Ctx, theme: RoomTheme, p: ThemePalette, walls: boolean[][]): void {
  const ink = shade(p.ink, -0.2);
  const rim = shade(p.wallTop, 0.42);
  // ambient occlusion on the floor next to walls (light from the top-left)
  for (let r = 0; r < ROWS; r++) {
    for (let q = 0; q < COLS; q++) {
      if (isWall(walls, q, r)) continue;
      const x = q * TILE, y = r * TILE;
      if (isWall(walls, q, r - 1)) {
        const g = c.createLinearGradient(0, y, 0, y + 22);
        g.addColorStop(0, rgba(p.ao, 0.45));
        g.addColorStop(1, rgba(p.ao, 0));
        c.fillStyle = g;
        c.fillRect(x, y, TILE, 22);
      }
      if (isWall(walls, q - 1, r)) {
        const g = c.createLinearGradient(x, 0, x + 16, 0);
        g.addColorStop(0, rgba(p.ao, 0.38));
        g.addColorStop(1, rgba(p.ao, 0));
        c.fillStyle = g;
        c.fillRect(x, y, 16, TILE);
      }
      if (isWall(walls, q + 1, r)) {
        const g = c.createLinearGradient(x + TILE, 0, x + TILE - 8, 0);
        g.addColorStop(0, rgba(p.ao, 0.2));
        g.addColorStop(1, rgba(p.ao, 0));
        c.fillStyle = g;
        c.fillRect(x + TILE - 8, y, 8, TILE);
      }
    }
  }
  // wall tops
  const tg = c.createLinearGradient(0, 0, W, H);
  tg.addColorStop(0, shade(p.wallTop, 0.08));
  tg.addColorStop(1, shade(p.wallTop, -0.1));
  c.fillStyle = tg;
  c.beginPath();
  for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) if (isWall(walls, q, r)) c.rect(q * TILE - 0.5, r * TILE - 0.5, TILE + 1, TILE + 1);
  c.fill();
  // a faint diagonal brush texture on the caps
  c.save();
  c.beginPath();
  for (let r = 0; r < ROWS; r++) for (let q = 0; q < COLS; q++) if (isWall(walls, q, r)) c.rect(q * TILE, r * TILE, TILE, TILE);
  c.clip();
  c.strokeStyle = rgba('#ffffff', 0.045);
  c.lineWidth = 6;
  c.beginPath();
  for (let d = -H; d < W; d += 22) {
    c.moveTo(d, 0);
    c.lineTo(d + H, H);
  }
  c.stroke();
  c.restore();
  // subtle plaster speckle on the tops
  for (let r = 0; r < ROWS; r++) {
    for (let q = 0; q < COLS; q++) {
      if (!isWall(walls, q, r)) continue;
      for (let i = 0; i < 5; i++) {
        c.fillStyle = rgba(hash2(q * 5 + i, r) < 0.5 ? '#ffffff' : p.ink, 0.06);
        c.fillRect(q * TILE + hash2(q, r * 9 + i) * TILE, r * TILE + hash2(q * 9 + i, r) * TILE, 3, 3);
      }
    }
  }
  // front faces and edges
  for (let r = 0; r < ROWS; r++) {
    for (let q = 0; q < COLS; q++) {
      if (!isWall(walls, q, r)) continue;
      const x = q * TILE, y = r * TILE;
      const south = !isWall(walls, q, r + 1) && r + 1 < ROWS;
      if (south) {
        facePattern(c, theme, p, x, y + TILE - FACE);
        // side caps where the face ends next to floor
        if (!isWall(walls, q - 1, r) || isWall(walls, q - 1, r + 1)) line(c, x + 1, y + TILE - FACE, x + 1, y + TILE, rgba(ink, 0.7), 2);
        if (!isWall(walls, q + 1, r) || isWall(walls, q + 1, r + 1)) line(c, x + TILE - 1, y + TILE - FACE, x + TILE - 1, y + TILE, rgba(ink, 0.7), 2);
        // the lit top edge where the top meets the face
        line(c, x, y + TILE - FACE, x + TILE, y + TILE - FACE, ink, 2.4);
        line(c, x, y + TILE - FACE - 2.4, x + TILE, y + TILE - FACE - 2.4, rim, 2.2);
      }
      const topBottom = south ? y + TILE - FACE : y + TILE;
      if (!isWall(walls, q, r - 1) && r > 0) {
        line(c, x, y + 1, x + TILE, y + 1, ink, 2.4);
        line(c, x, y + 3.4, x + TILE, y + 3.4, rim, 2);
      }
      if (!isWall(walls, q - 1, r) && q > 0) {
        line(c, x + 1, y, x + 1, topBottom, ink, 2.4);
        line(c, x + 3.4, y, x + 3.4, topBottom, rim, 2);
      }
      if (!isWall(walls, q + 1, r) && q < COLS - 1) {
        line(c, x + TILE - 1, y, x + TILE - 1, topBottom, ink, 2.4);
        line(c, x + TILE - 3.4, y, x + TILE - 3.4, topBottom, rgba(rim, 0.45), 1.4);
        c.fillStyle = rgba(p.ink, 0.12);
        c.fillRect(x + TILE - 6, y, 4.5, topBottom - y);
      }
    }
  }
}

function paintRoom(c: Ctx, theme: RoomTheme, walls: boolean[][]): void {
  const p = palette(theme);
  c.save();
  clipFloor(c, walls);
  switch (theme) {
    case 'laundry':
      floorLaundry(c, p);
      break;
    case 'hallway':
      planks(c, p, 12, 1);
      runner(c, p);
      break;
    case 'kids':
      floorKids(c, p);
      break;
    case 'office':
      planks(c, p, 16, 1.4);
      break;
    case 'spin':
      floorSpin(c, p);
      break;
  }
  c.restore();
  paintWalls(c, theme, p, walls);
}

interface Spot {
  x: number;
  y: number;
  r: number;
}
const spotCache = new Map<string, Spot[]>();
function wetSpots(walls: boolean[][], key: string): Spot[] {
  const hit = spotCache.get(key);
  if (hit) return hit;
  const out: Spot[] = [];
  for (let i = 0; i < 40 && out.length < 6; i++) {
    const q = Math.floor(hash2(i, 77) * COLS), r = Math.floor(hash2(i, 78) * ROWS);
    if (isWall(walls, q, r) || isWall(walls, q, r - 1)) continue;
    out.push({ x: ROOM_X + q * TILE + TILE / 2, y: ROOM_Y + r * TILE + TILE / 2, r: 16 + hash2(i, 79) * 14 });
  }
  if (spotCache.size > 16) spotCache.clear();
  spotCache.set(key, out);
  return out;
}

/** The room floor and walls: one cached raster per theme + walls grid; only the wet shimmer is per frame. */
export function drawFloor(c: Ctx, theme: RoomTheme, walls: boolean[][], t: number): void {
  const wk = wallsKey(walls);
  const s = sprite(`floor|${theme}|${wk}`, ctxScale(c), 0, 0, W, H, (cc) => paintRoom(cc, theme, walls));
  blit(c, s, ROOM_X, ROOM_Y);
  if (theme === 'spin') {
    c.globalCompositeOperation = 'lighter';
    const img = tintedGlow('#8fd0ff');
    for (const sp of wetSpots(walls, wk)) {
      const k = 0.5 + Math.sin(t * 1.3 + sp.x * 0.01) * 0.5;
      drawGlow(c, img, sp.x + Math.sin(t * 0.7 + sp.y) * 4, sp.y, sp.r, 0.08 + k * 0.08);
    }
    c.globalCompositeOperation = 'source-over';
  }
}

/** A slippery puddle (the '~' tiles): centre (x, y), size ≈ diameter, with a slow ripple. */
export function drawPuddle(c: Ctx, x: number, y: number, size: number, t: number): void {
  const r = size / 2;
  const g = c.createRadialGradient(x - r * 0.3, y - r * 0.2, 1, x, y, r);
  g.addColorStop(0, 'rgba(190,230,255,0.75)');
  g.addColorStop(0.7, 'rgba(110,170,220,0.55)');
  g.addColorStop(1, 'rgba(80,140,200,0.35)');
  c.beginPath();
  c.moveTo(x - r, y);
  c.bezierCurveTo(x - r, y - r * 0.55, x - r * 0.2, y - r * 0.6, x + r * 0.2, y - r * 0.5);
  c.bezierCurveTo(x + r * 0.9, y - r * 0.55, x + r * 1.05, y - r * 0.05, x + r * 0.85, y + r * 0.25);
  c.bezierCurveTo(x + r * 0.6, y + r * 0.6, x - r * 0.4, y + r * 0.55, x - r * 0.75, y + r * 0.35);
  c.quadraticCurveTo(x - r * 1.05, y + r * 0.2, x - r, y);
  c.closePath();
  c.fillStyle = g;
  c.fill();
  c.lineWidth = 1.6;
  c.strokeStyle = 'rgba(60,120,180,0.55)';
  c.stroke();
  const ph = (t * 0.5) % 1;
  ellipse(c, x + r * 0.1, y, r * 0.2 + ph * r * 0.5, (r * 0.2 + ph * r * 0.5) * 0.45, undefined, `rgba(255,255,255,${((1 - ph) * 0.6).toFixed(3)})`, 1.2);
  ellipse(c, x - r * 0.45, y - r * 0.2, r * 0.22, r * 0.07, 'rgba(255,255,255,0.7)', undefined, 0, -0.2);
}
