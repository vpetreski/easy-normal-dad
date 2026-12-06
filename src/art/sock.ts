import type { SockPose } from '../contracts';
import { shade } from './color';
import { SOCK_HERO, SOCK_PAIR, type SockLook } from './palette';
import { type Ctx, TAU, clamp, circle, ellipse, line, softShadow } from './util';

/** The sock is drawn in a local frame facing right, sole centre at (0, 0), up is negative y. Height ≈ 43. */
const S = 1; // local units → design px
const SOLE = 14; // sole sits this many px below the pose centre

type Eyes = 'open' | 'wide' | 'happy' | 'scream';
type Mouth = 'smile' | 'wavy' | 'scream' | 'grin' | 'o';

export interface SockFace {
  eyes: Eyes;
  mouth: Mouth;
  lookX: number; // -1..1 in the local (facing-right) frame
  lookY: number;
  blink: number; // 0 open .. 1 closed
  worried: number; // 0..1 brow tilt
  blush: boolean;
  sweat: boolean;
}

const NEUTRAL: SockFace = { eyes: 'open', mouth: 'smile', lookX: 0.4, lookY: 0, blink: 0, worried: 0, blush: false, sweat: false };

function bodyPath(c: Ctx): void {
  c.moveTo(-11, -29);
  c.lineTo(-11, -9);
  c.bezierCurveTo(-11, -1.5, -6.5, 0, 0, 0);
  c.lineTo(13, 0);
  c.bezierCurveTo(20.5, 0, 23.5, -4, 22.5, -8.5);
  c.bezierCurveTo(21.5, -12.5, 17.5, -14, 12, -14);
  c.lineTo(10.5, -14);
  c.bezierCurveTo(8, -14, 7, -16, 7, -19);
  c.lineTo(7, -29);
  c.closePath();
}

function drawBear(c: Ctx, L: SockLook, x: number, y: number, m: number): void {
  const ol = shade(L.bear, -0.55);
  c.lineWidth = 1.2;
  for (const s of [-1, 1]) {
    circle(c, x + s * 3.9, y - 3.9, 2.1, L.bear, ol, 1.2);
    circle(c, x + s * 3.9, y - 3.9, 0.95, L.bearLight);
  }
  circle(c, x, y, 4.9, L.bear, ol, 1.3);
  ellipse(c, x + m * 0.5, y + 1.6, 2.5, 1.8, L.bearLight);
  ellipse(c, x + m * 0.5, y + 0.9, 1, 0.75, '#2a1626');
  circle(c, x - 1.8 + m * 0.5, y - 1.3, 0.75, '#2a1626');
  circle(c, x + 1.8 + m * 0.5, y - 1.3, 0.75, '#2a1626');
}

function drawEye(c: Ctx, L: SockLook, ex: number, ey: number, f: SockFace, jx: number): void {
  const ol = L.outline;
  if (f.eyes === 'happy') {
    c.beginPath();
    c.arc(ex, ey + 2, 3.4, Math.PI * 1.12, Math.PI * 1.88);
    c.lineWidth = 2.1;
    c.strokeStyle = ol;
    c.stroke();
    return;
  }
  const wide = f.eyes === 'wide' || f.eyes === 'scream';
  const rx = wide ? 5 : 4.3;
  const ry = (wide ? 6.1 : 5.2) * (1 - clamp(f.blink, 0, 1) * 0.88);
  ellipse(c, ex, ey, rx, ry, '#ffffff', ol, 1.5);
  if (ry < 1.5) return;
  const pr = f.eyes === 'scream' ? 1.25 : wide ? 1.75 : 2.55;
  const px = ex + f.lookX * (rx - pr - 0.6) * 0.7 + jx;
  const py = ey + 0.5 + f.lookY * (ry - pr - 0.6) * 0.6;
  circle(c, px, py, pr, '#2a1630');
  circle(c, px - pr * 0.35, py - pr * 0.45, Math.max(0.55, pr * 0.38), '#ffffff');
}

/** Draw the sock figure in its local frame (facing right, sole at the origin). */
export function drawSockFigure(c: Ctx, L: SockLook, f: SockFace = NEUTRAL, mirrorBear = false, t = 0): void {
  c.lineJoin = 'round';
  c.lineCap = 'round';
  // body with a top-left key light
  const g = c.createLinearGradient(-12, -30, 18, 2);
  g.addColorStop(0, L.hi);
  g.addColorStop(0.38, L.body);
  g.addColorStop(1, L.dark);
  c.beginPath();
  bodyPath(c);
  c.fillStyle = g;
  c.fill();
  c.save();
  c.clip();
  circle(c, -8.5, -2.5, 7.5, L.heel);
  circle(c, 21.5, -7, 8.5, L.heel);
  c.beginPath();
  c.arc(21.5, -7, 8.5, Math.PI * 0.62, Math.PI * 1.38);
  c.lineWidth = 1;
  c.strokeStyle = 'rgba(80,10,40,0.22)';
  c.stroke();
  c.strokeStyle = 'rgba(255,255,255,0.16)';
  c.lineWidth = 1;
  for (let x = -8.5; x <= 5; x += 3) line(c, x, -28, x, -12, 'rgba(255,255,255,0.15)', 1);
  ellipse(c, -7, -22, 2.4, 6, 'rgba(255,255,255,0.32)');
  // a soft core shadow along the sole
  ellipse(c, 6, 1.5, 18, 3.5, 'rgba(120,20,70,0.22)');
  c.restore();
  c.beginPath();
  bodyPath(c);
  c.lineWidth = 2.6;
  c.strokeStyle = L.outline;
  c.stroke();

  drawBear(c, L, -2, -13.5, mirrorBear ? -1 : 1);

  // mouth, just under the cuff
  const mx = -2, my = -25.2;
  c.lineWidth = 1.6;
  c.strokeStyle = L.outline;
  switch (f.mouth) {
    case 'smile':
      c.beginPath();
      c.arc(mx, my - 1.4, 2.4, Math.PI * 0.18, Math.PI * 0.82);
      c.stroke();
      break;
    case 'wavy':
      c.beginPath();
      c.moveTo(mx - 3.2, my);
      for (let i = 1; i <= 4; i++) c.lineTo(mx - 3.2 + i * 1.6, my + (i % 2 ? -1 : 0.6));
      c.stroke();
      break;
    case 'o':
      ellipse(c, mx, my + 0.4, 1.5, 1.8, '#5a1030', L.outline, 1.2);
      break;
    case 'grin':
      c.beginPath();
      c.arc(mx, my - 1.2, 3.2, 0, Math.PI);
      c.closePath();
      c.fillStyle = '#5a1030';
      c.fill();
      c.stroke();
      ellipse(c, mx, my + 1.2, 1.6, 0.8, '#ff6f91');
      break;
    case 'scream': {
      const o = 0.6 + Math.abs(Math.sin(t * 22)) * 0.4;
      ellipse(c, mx, my + 1.6, 3.1, 3.6 * o + 1.2, '#4a0c26', L.outline, 1.4);
      ellipse(c, mx, my + 2.8 * o + 0.8, 1.9, 1.2, '#ff6f91');
      break;
    }
  }

  // white ribbed cuff
  const cg = c.createLinearGradient(0, -43, 0, -28);
  cg.addColorStop(0, L.cuff);
  cg.addColorStop(1, L.cuffShade);
  c.beginPath();
  c.moveTo(-13, -38);
  c.quadraticCurveTo(-13, -43, -8, -43);
  c.lineTo(4, -43);
  c.quadraticCurveTo(9, -43, 9, -38);
  c.lineTo(9, -31);
  c.quadraticCurveTo(9, -28, 6, -28);
  c.lineTo(-10, -28);
  c.quadraticCurveTo(-13, -28, -13, -31);
  c.closePath();
  c.fillStyle = cg;
  c.fill();
  c.save();
  c.clip();
  for (let x = -11.4; x < 9; x += 2.6) line(c, x, -43, x, -28, 'rgba(150,110,140,0.2)', 0.9);
  line(c, -13, -29.6, 9, -29.6, 'rgba(150,110,140,0.25)', 1);
  c.restore();
  c.lineWidth = 2.4;
  c.strokeStyle = L.outline;
  c.stroke();

  if (f.blush) {
    ellipse(c, -11, -30.6, 2.6, 1.4, 'rgba(255,90,140,0.5)');
    ellipse(c, 7, -30.6, 2.6, 1.4, 'rgba(255,90,140,0.5)');
  }
  const jx = f.eyes === 'scream' ? Math.sin(t * 50) * 0.5 : 0;
  drawEye(c, L, -6.6, -36, f, jx);
  drawEye(c, L, 2.6, -36, f, jx);
  if (f.worried > 0.05) {
    const w = f.worried * 1.8;
    line(c, -10.4, -42.6 + w * 0.2, -4.2, -43.2 - w, L.outline, 1.6);
    line(c, 0.2, -43.2 - w, 6.4, -42.6 + w * 0.2, L.outline, 1.6);
  }
  if (f.sweat) {
    c.beginPath();
    c.moveTo(11.5, -45);
    c.quadraticCurveTo(14.5, -40, 11.5, -38.5);
    c.quadraticCurveTo(8.5, -40, 11.5, -45);
    c.fillStyle = '#9fe3ff';
    c.fill();
    c.lineWidth = 1.1;
    c.strokeStyle = '#3d86b8';
    c.stroke();
  }
}

// Tiny cosmetic memory per variant (facing hysteresis and a squash spring). Not game state.
interface Mem {
  t: number;
  speed: number;
  squash: number;
  vel: number;
  facing: number;
}
const mem: Record<string, Mem> = {};

function memory(p: SockPose, speed: number): Mem {
  let m = mem[p.variant];
  if (!m) {
    m = { t: p.t, speed, squash: 0, vel: 0, facing: p.variant === 'pair' ? -1 : 1 };
    mem[p.variant] = m;
  }
  const dt = p.t - m.t;
  if (dt < 0 || dt > 0.5) {
    m.squash = 0;
    m.vel = 0;
  } else if (dt > 0) {
    const h = Math.min(dt, 1 / 30);
    const decel = m.speed - speed;
    if (decel > 25 && speed < 60) m.vel += clamp(decel / 230, 0, 1.6) * 7;
    m.vel += (-320 * m.squash - 15 * m.vel) * h;
    m.squash = clamp(m.squash + m.vel * h, -0.35, 0.45);
  }
  const dir = Math.cos(p.angle);
  if (Math.abs(dir) > 0.2) m.facing = dir > 0 ? 1 : -1;
  m.t = p.t;
  m.speed = speed;
  return m;
}

function blinkAt(t: number, seed: number): number {
  const ph = (t + seed) % 3.4;
  return ph < 0.14 ? 1 - Math.abs(ph / 0.07 - 1) : 0;
}

function drawHidden(c: Ctx, p: SockPose, L: SockLook, facing: number): void {
  const x = p.x, y = p.y + 6;
  softShadow(c, x, y + 2, 22, 8, 0.55);
  ellipse(c, x - facing * 3, y + 1, 16, 5.5, shade(L.body, -0.45));
  // the toe peeking out
  c.save();
  c.translate(x + facing * 9, y + 1);
  c.scale(facing, 1);
  c.beginPath();
  c.moveTo(-5, 3);
  c.bezierCurveTo(-5, -5, 9, -6, 9, 1);
  c.quadraticCurveTo(9, 4, 5, 4);
  c.lineTo(-5, 4);
  c.closePath();
  const g = c.createLinearGradient(0, -5, 0, 4);
  g.addColorStop(0, L.hi);
  g.addColorStop(1, L.heel);
  c.fillStyle = g;
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = L.outline;
  c.stroke();
  c.restore();
  // eyes blinking in the dark
  const b = blinkAt(p.t, p.variant === 'pair' ? 1.3 : 0);
  const ry = 2.6 * (1 - b * 0.9);
  for (const ex of [-6, 0]) {
    const cx = x - facing * 2 + ex * facing;
    ellipse(c, cx, y - 3, 2.2, ry, '#ffffff');
    if (ry > 1) circle(c, cx + facing * 0.6, y - 2.6, 1.1, '#2a1630');
  }
}

/** The hero (or the pair) at a pose: idle, walk, dash, scared, hidden, caught, happy. */
export function drawSock(c: Ctx, p: SockPose): void {
  const L = p.variant === 'pair' ? SOCK_PAIR : SOCK_HERO;
  const speed = Math.hypot(p.vx, p.vy);
  const m = memory(p, speed);
  const facing = m.facing;
  if (p.hidden && !p.caught) {
    drawHidden(c, p, L, facing);
    return;
  }
  const t = p.t;
  const sn = clamp(speed / 230, 0, 1.6);
  const walk = Math.min(sn, 1);
  const seed = p.variant === 'pair' ? 1.7 : 0;
  const face: SockFace = { ...NEUTRAL, blink: blinkAt(t, seed) };
  const va = Math.atan2(p.vy, p.vx);
  face.lookX = speed > 10 ? Math.abs(Math.cos(va)) * 0.9 : 0.35 + Math.sin(t * 0.7 + seed) * 0.3;
  face.lookY = speed > 10 ? Math.sin(va) * 0.8 : Math.sin(t * 0.53 + seed) * 0.25;

  let ox = 0, lift = 0, rot = 0, spin = 0;
  const breathe = Math.sin(t * 3.2 + seed) * 0.03;
  let sx = 1 - breathe * 0.5 + m.squash * 0.32;
  let sy = 1 + breathe - m.squash * 0.38;

  if (p.caught) {
    spin = t * 14;
    const pulse = 0.86 + Math.sin(t * 20) * 0.07;
    sx = pulse;
    sy = pulse;
    face.eyes = 'scream';
    face.mouth = 'scream';
    face.worried = 1;
    face.blink = 0;
  } else if (p.happy) {
    const b = Math.abs(Math.sin(t * 7));
    lift = b * 9;
    const land = Math.pow(1 - b, 4);
    sx += land * 0.16;
    sy -= land * 0.18 - b * 0.06;
    face.eyes = 'happy';
    face.mouth = 'grin';
    face.blush = true;
    rot = Math.sin(t * 3.5) * 0.08;
  } else {
    const ph = t * 16;
    lift = Math.abs(Math.sin(ph)) * 3 * walk;
    rot = Math.sin(ph) * 0.12 * walk + 0.07 * walk;
    if (p.scared > 0.01) {
      ox = Math.sin(t * 71) * 1.6 * p.scared;
      face.worried = p.scared;
      if (p.scared > 0.3) {
        face.eyes = 'wide';
        face.mouth = p.scared > 0.6 ? 'wavy' : 'o';
      }
      face.sweat = p.scared > 0.6;
    }
    if (p.dashing) {
      face.mouth = 'o';
      face.blink = 0;
    }
  }

  const shadowK = 1 - lift / 28;
  softShadow(c, p.x + 2, p.y + SOLE, 15 * shadowK, 5 * shadowK, 0.34);

  if (p.dashing && !p.caught) drawSpeedLines(c, p.x, p.y - 6, va, t);

  c.save();
  c.translate(p.x + ox, p.y + SOLE - lift);
  const cy = -20 * S;
  if (p.dashing && !p.caught) {
    c.translate(0, cy);
    c.rotate(va);
    c.scale(1.28, 0.8);
    c.rotate(-va);
    c.translate(0, -cy);
    rot += 0.18;
  }
  if (spin) {
    c.translate(0, cy);
    c.rotate(spin);
    c.translate(0, -cy);
  }
  c.rotate(rot * facing);
  c.scale(S * sx * facing, S * sy);
  drawSockFigure(c, L, face, p.variant === 'pair', t);
  c.restore();

  if (p.caught) drawSwirl(c, p.x, p.y - 6, t);
}

function drawSpeedLines(c: Ctx, x: number, y: number, va: number, t: number): void {
  const bx = -Math.cos(va), by = -Math.sin(va);
  const nx = -by, ny = bx;
  c.lineCap = 'round';
  for (let i = 0; i < 5; i++) {
    const off = (i - 2) * 6.5;
    const ph = (t * 90 + i * 37) % 26;
    const start = 16 + ph * 0.6;
    const len = 10 + ((i * 7) % 5) * 3;
    const a = 0.8 * (1 - ph / 26);
    const sx = x + bx * start + nx * off, sy = y + by * start + ny * off;
    line(c, sx, sy, sx + bx * len, sy + by * len, `rgba(255,255,255,${a.toFixed(2)})`, 2.2);
  }
}

function drawSwirl(c: Ctx, x: number, y: number, t: number): void {
  c.save();
  c.translate(x, y);
  c.rotate(-t * 9);
  c.lineCap = 'round';
  for (let i = 0; i < 3; i++) {
    const r = 22 + i * 5;
    c.beginPath();
    c.arc(0, 0, r, (i * TAU) / 3, (i * TAU) / 3 + 1.6);
    c.lineWidth = 3 - i * 0.6;
    c.strokeStyle = `rgba(150,215,255,${(0.85 - i * 0.2).toFixed(2)})`;
    c.stroke();
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * TAU) / 4 + t * 3;
    circle(c, Math.cos(a) * 30, Math.sin(a) * 30, 2, 'rgba(220,245,255,0.85)');
  }
  c.restore();
}

/** Static sock for logos and the HUD; (x, y) is the visual centre, size the overall height. */
export function drawSockIcon(c: Ctx, x: number, y: number, size: number, variant: 'hero' | 'pair' = 'hero'): void {
  const k = size / 46;
  c.save();
  c.translate(x - 4 * k, y + 21 * k);
  c.scale(k, k);
  drawSockFigure(c, variant === 'pair' ? SOCK_PAIR : SOCK_HERO, { ...NEUTRAL, lookX: 0.5, blush: true }, variant === 'pair');
  c.restore();
}
