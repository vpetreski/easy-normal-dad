import type { MachinePose, MachineState } from '../contracts';
import { rgba } from './color';
import { type Ctx, TAU, circle, clamp, drawGlow, ellipse, fillRR, glowSprite, line, rr, softShadow, starPath, tintedGlow } from './util';

interface MachineLook {
  hi: string;
  lo: string;
  outline: string;
  lid: string;
  panel: string;
  chromeHi: string;
  chromeLo: string;
  led: string;
  ledAngry: string;
}

const WASHER: MachineLook = {
  hi: '#ffffff', lo: '#d3dbe6', outline: '#475266', lid: '#ffffff', panel: '#e6ebf2',
  chromeHi: '#f4f7fb', chromeLo: '#98a4b4', led: '#47d3ff', ledAngry: '#ff4257',
};
const DRYER: MachineLook = {
  hi: '#a7b2c0', lo: '#5f6a79', outline: '#232a35', lid: '#b9c3cf', panel: '#77828f',
  chromeHi: '#dfe5ec', chromeLo: '#5a6573', led: '#ffae3d', ledAngry: '#ff5a2a',
};

type Brow = 'calm' | 'angry' | 'raised' | 'droop' | 'sleepy';

interface Mood {
  drum: number;
  shake: number;
  waddle: number;
  brow: Brow;
  red: number; // door glow 0..1
}

function moodFor(state: MachineState, st: number, rage: number): Mood {
  let m: Mood;
  switch (state) {
    case 'patrol': m = { drum: 2, shake: 0.5, waddle: 0.06, brow: 'calm', red: 0 }; break;
    case 'chase': m = { drum: 7, shake: 1.1, waddle: 0.1, brow: 'angry', red: 0.25 }; break;
    case 'search': m = { drum: 2.5, shake: 0.5, waddle: 0.05, brow: 'raised', red: 0 }; break;
    case 'charge': {
      const k = clamp(st / 0.8, 0, 1);
      m = { drum: 4 + k * 14, shake: 0.8 + k * 3.6, waddle: 0, brow: 'angry', red: 0.35 + k * 0.65 };
      break;
    }
    case 'spin': m = { drum: 26, shake: 1.4, waddle: 0, brow: 'angry', red: 0.6 }; break;
    case 'stunned': m = { drum: 0.4, shake: 0, waddle: 0, brow: 'droop', red: 0 }; break;
    case 'asleep': m = { drum: 0.25, shake: 0, waddle: 0, brow: 'sleepy', red: 0 }; break;
    default: m = { drum: 1, shake: 0.35, waddle: 0, brow: 'calm', red: 0 };
  }
  m.shake += rage * 1.3;
  m.drum += rage * 4;
  m.red = clamp(m.red + rage * 0.45, 0, 1);
  return m;
}

const X0 = -28, Y0 = -33, BW = 56, BH = 58, DOOR_Y = 9.5;

/** The washing machine (or the dryer) at a pose. Faces the camera; looks and leans toward `angle`. */
export function drawMachine(c: Ctx, p: MachinePose): void {
  const dryer = p.kind === 'dryer';
  const state: MachineState = dryer && p.state === 'asleep' ? 'idle' : p.state;
  const L = dryer ? DRYER : WASHER;
  const sc = p.boss ? 40 / 26 : 1;
  const rage = clamp(p.rage, 0, 1);
  const t = p.t, st = p.stateT;
  const m = moodFor(state, st, rage);
  const fx = Math.cos(p.angle), fy = Math.sin(p.angle);

  c.save();
  c.translate(p.x, p.y);
  c.scale(sc, sc);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  softShadow(c, 2, 26, 34, 9.5, 0.4);
  if (state === 'search') drawScanBeam(c, p.angle + Math.sin(st * 2.4) * 0.62, t);
  if (state === 'spin') {
    for (let i = 3; i >= 1; i--) {
      c.globalAlpha = 0.14 / i + 0.04;
      fillRR(c, X0 - fx * i * 10, Y0 - 4 - fy * i * 10, BW, BH, 10, dryer ? '#9aa6b5' : '#eef3fa');
    }
    c.globalAlpha = 1;
  }
  const sx = Math.sin(t * 47) * m.shake + Math.sin(t * 29) * m.shake * 0.5;
  const sy = Math.cos(t * 41) * m.shake * 0.55;
  c.translate(sx, sy - 4);

  // feet
  const moving = state === 'patrol' || state === 'chase' || state === 'search';
  const fr = state === 'chase' ? 16 : 10;
  for (const s of [-1, 1]) {
    const lift = moving ? Math.max(0, Math.sin(t * fr + (s > 0 ? Math.PI : 0))) * 2.6 : 0;
    fillRR(c, s * 16 - 6, 24 - lift, 12, 7, 3.5, '#3b4352', '#232833', 1.5);
  }

  const wad = Math.sin(t * (state === 'chase' ? 14 : 9)) * m.waddle + fx * (moving ? 0.04 : 0);
  c.rotate(wad);

  drawBody(c, L, dryer);
  drawPanel(c, L, state, m, t, dryer);
  drawBrows(c, L, m.brow, t, state === 'charge' || state === 'chase' || state === 'spin' || rage > 0.6);
  const ajar = state === 'stunned';
  drawDoor(c, L, dryer, state, m, t, fx, fy, ajar);
  if (p.boss) drawDamage(c, clamp(p.health ?? 1, 0, 1), t);

  // door glow (rage / telegraph) and dryer heat
  if (m.red > 0.02) {
    const pulse = state === 'charge' ? 0.75 + Math.sin(t * (10 + st * 30)) * 0.25 : 1;
    c.globalCompositeOperation = 'lighter';
    drawGlow(c, tintedGlow('#ff3030'), 0, DOOR_Y, 34 + m.red * 14, m.red * 0.7 * pulse);
    c.globalCompositeOperation = 'source-over';
  }
  if (dryer) {
    c.globalCompositeOperation = 'lighter';
    drawGlow(c, tintedGlow('#ff9a3a'), 0, DOOR_Y, 32, 0.35 + Math.sin(t * 3) * 0.05);
    c.globalCompositeOperation = 'source-over';
  }

  // state extras above the body
  if (state === 'charge') drawSteam(c, t, clamp(st / 0.3, 0, 1));
  if (state === 'spin') drawSuds(c, t);
  if (state === 'stunned') drawStars(c, t);
  if (state === 'asleep') drawZzz(c, t);
  if (dryer) drawLint(c, t);
  c.restore();

  if (p.boss) drawPips(c, p.x, p.y - 58 * sc - 6, clamp(p.health ?? 1, 0, 1), t);
}

function drawBody(c: Ctx, L: MachineLook, dryer: boolean): void {
  const g = c.createLinearGradient(X0, Y0, X0 + BW * 0.6, Y0 + BH);
  g.addColorStop(0, L.hi);
  g.addColorStop(1, L.lo);
  fillRR(c, X0, Y0, BW, BH, 10, g, L.outline, 2.8);
  // lid (the top face in 3/4 view)
  c.beginPath();
  rr(c, X0 + 3, Y0 + 2.5, BW - 6, 7.5, 5);
  c.fillStyle = L.lid;
  c.fill();
  line(c, X0 + 4, Y0 + 10.8, X0 + BW - 4, Y0 + 10.8, rgba(L.outline, 0.25), 1.4);
  // rim light on the left edge, core shadow on the right
  line(c, X0 + 3, Y0 + 14, X0 + 3, Y0 + BH - 9, 'rgba(255,255,255,0.55)', 1.6);
  line(c, X0 + BW - 3.5, Y0 + 14, X0 + BW - 3.5, Y0 + BH - 9, rgba(L.outline, 0.18), 2);
  if (dryer) for (let i = 0; i < 4; i++) line(c, -10 + i * 6, Y0 + 6, -6 + i * 6, Y0 + 6, '#4a5462', 1.6);
  else fillRR(c, -22, Y0 + 4, 12, 4.5, 2, '#d8e0ea', rgba(L.outline, 0.4), 1);
}

function drawPanel(c: Ctx, L: MachineLook, state: MachineState, m: Mood, t: number, dryer: boolean): void {
  fillRR(c, X0 + 4, -21.5, BW - 8, 12, 3.5, L.panel, rgba(L.outline, 0.4), 1.2);
  fillRR(c, -22.5, -18.6, 8, 6.2, 1.6, '#1d2733');
  const angry = m.brow === 'angry';
  const digit = angry ? L.ledAngry : dryer ? L.led : '#7cffb2';
  const on = state === 'asleep' ? (Math.sin(t * 2) > 0 ? 0.6 : 0.15) : 1;
  c.globalAlpha = on;
  for (let i = 0; i < 2; i++) fillRR(c, -21.3 + i * 3.2, -17.3, 2.3, 3.6, 0.6, digit);
  c.globalAlpha = 1;
  circle(c, 18, -15.5, 3.8, L.chromeHi, L.outline, 1.4);
  const ka = t * m.drum * 0.15;
  line(c, 18, -15.5, 18 + Math.cos(ka) * 2.6, -15.5 + Math.sin(ka) * 2.6, L.outline, 1.3);
}

function drawBrows(c: Ctx, L: MachineLook, brow: Brow, t: number, angry: boolean): void {
  const blink = t % 4.2 < 0.13;
  const col = angry ? L.ledAngry : L.led;
  for (const s of [-1, 1]) {
    let a: number, dy: number;
    switch (brow) {
      case 'angry': a = 0.38; dy = 1; break;
      case 'raised': a = s < 0 ? -0.3 : 0.05; dy = s < 0 ? -2.5 : 0; break;
      case 'droop': a = -0.32; dy = 1.5; break;
      case 'sleepy': a = 0; dy = 2; break;
      default: a = -0.06; dy = 0;
    }
    c.save();
    c.translate(s * 7.4, -15.6 + dy * 0.6);
    c.rotate(a * -s);
    fillRR(c, -5.4, -2, 10.8, 4, 2, blink || brow === 'sleepy' ? rgba(col, 0.3) : col, rgba(L.outline, 0.8), 1.1);
    if (!blink && brow !== 'sleepy') fillRR(c, -3.8, -1.2, 5, 1.2, 0.6, 'rgba(255,255,255,0.7)');
    c.restore();
    if (!blink && brow !== 'sleepy') {
      c.globalCompositeOperation = 'lighter';
      drawGlow(c, tintedGlow(col), s * 7.4, -15.6 + dy * 0.6, 10, 0.5);
      c.globalCompositeOperation = 'source-over';
    }
  }
}

function drawDoor(c: Ctx, L: MachineLook, dryer: boolean, state: MachineState, m: Mood, t: number, fx: number, fy: number, ajar: boolean): void {
  const R = 16, G = 12;
  if (ajar) {
    circle(c, 0, DOOR_Y, R - 1, '#121822', L.outline, 2);
    ellipse(c, -2, DOOR_Y + 6, 7, 3.5, '#ff6b8b');
    c.save();
    c.translate(10, DOOR_Y);
    c.scale(0.7, 1);
    c.translate(0, -DOOR_Y);
  }
  const rg = c.createLinearGradient(-R, DOOR_Y - R, R, DOOR_Y + R);
  rg.addColorStop(0, L.chromeHi);
  rg.addColorStop(1, L.chromeLo);
  circle(c, 0, DOOR_Y, R, rg, L.outline, 2.4);
  circle(c, 0, DOOR_Y, G + 1.6, rgba(L.outline, 0.5));

  c.save();
  c.beginPath();
  c.arc(0, DOOR_Y, G, 0, TAU);
  c.clip();
  if (dryer) {
    const dg = c.createRadialGradient(0, DOOR_Y, 1, 0, DOOR_Y, G);
    dg.addColorStop(0, '#ffd27a');
    dg.addColorStop(0.55, '#ff8a2a');
    dg.addColorStop(1, '#7a2a12');
    c.fillStyle = dg;
    c.fillRect(-G, DOOR_Y - G, G * 2, G * 2);
  } else {
    c.fillStyle = '#1b2a44';
    c.fillRect(-G, DOOR_Y - G, G * 2, G * 2);
  }
  const da = t * m.drum;
  if (state === 'asleep') {
    c.fillStyle = L.lid;
    c.fillRect(-G, DOOR_Y - G, G * 2, G * 2);
    c.restore();
    c.beginPath();
    c.arc(0, DOOR_Y - 3, 9, Math.PI * 0.18, Math.PI * 0.82);
    c.lineWidth = 2.4;
    c.strokeStyle = L.outline;
    c.stroke();
    for (const a of [0.32, 0.5, 0.68]) {
      const x = Math.cos(Math.PI * a) * 9, y = DOOR_Y - 3 + Math.sin(Math.PI * a) * 9;
      line(c, x, y, x * 1.2, y + 3, L.outline, 1.4);
    }
  } else {
    if (!dryer) {
      const slosh = clamp(m.drum / 6, 0.3, 1);
      if (state === 'spin') {
        c.beginPath();
        c.arc(0, DOOR_Y, G - 2.5, 0, TAU);
        c.lineWidth = 6;
        c.strokeStyle = '#4cb8ff';
        c.stroke();
      } else {
        c.save();
        c.translate(0, DOOR_Y);
        c.rotate(Math.sin(t * 2.1) * 0.28 * slosh);
        const lvl = 1.5 + Math.sin(t * 1.3) * 1;
        c.beginPath();
        c.moveTo(-G - 2, lvl);
        for (let x = -G - 2; x <= G + 2; x += 3) c.lineTo(x, lvl + Math.sin(x * 0.45 + t * 6) * 1.3 * slosh);
        c.lineTo(G + 2, G + 2);
        c.lineTo(-G - 2, G + 2);
        c.closePath();
        const wg = c.createLinearGradient(0, lvl - 2, 0, G);
        wg.addColorStop(0, '#6fd2ff');
        wg.addColorStop(1, '#2468c8');
        c.fillStyle = wg;
        c.fill();
        c.restore();
      }
    }
    const cols = dryer ? ['#7a3010', '#92401a', '#6a2a0e'] : ['#ff6b8b', '#ffd166', '#7bd88f'];
    for (let i = 0; i < 3; i++) {
      const a = da + (i * TAU) / 3;
      const r = state === 'spin' ? 8.5 : 6.5;
      const col = cols[i] ?? '#fff';
      if (state === 'spin') {
        c.beginPath();
        c.arc(0, DOOR_Y, r, a, a + 1.1);
        c.lineWidth = 3;
        c.strokeStyle = col;
        c.stroke();
      } else {
        ellipse(c, Math.cos(a) * r, DOOR_Y + Math.sin(a) * r, 3.8, 2.4, col, undefined, 0, a + 0.8);
      }
    }
    if (ajar) {
      c.beginPath();
      for (let i = 0; i < 40; i++) {
        const a = i * 0.45 + t * 6, r = i * 0.28;
        if (i === 0) c.moveTo(0, DOOR_Y);
        else c.lineTo(Math.cos(a) * r, DOOR_Y + Math.sin(a) * r);
      }
      c.lineWidth = 1.6;
      c.strokeStyle = '#ffffff';
      c.stroke();
    } else {
      // the pupil: the drum hub looks at the target
      const px = fx * 4.2, py = DOOR_Y + fy * 3.4;
      circle(c, px, py, 4.6, dryer ? '#3a1406' : '#0b1220');
      circle(c, px - 1.5, py - 1.6, 1.5, '#ffffff');
    }
    if (!dryer && state !== 'spin') {
      for (let i = 0; i < 3; i++) {
        const ph = (t * 0.7 + i * 0.33) % 1;
        circle(c, -6 + i * 6 + Math.sin(ph * 9 + i) * 1.2, DOOR_Y + 9 - ph * 16, 1 + i * 0.3, undefined, 'rgba(255,255,255,0.6)', 0.8);
      }
    }
    c.restore();
  }
  // glass gloss
  c.beginPath();
  c.arc(0, DOOR_Y, G - 2.5, Math.PI * 1.05, Math.PI * 1.45);
  c.lineWidth = 2.6;
  c.strokeStyle = 'rgba(255,255,255,0.6)';
  c.stroke();
  circle(c, 0, DOOR_Y, G, undefined, rgba(L.outline, 0.9), 1.6);
  // hinge
  fillRR(c, -R - 2.5, DOOR_Y - 5, 4, 10, 1.5, L.chromeLo, L.outline, 1.1);
  if (ajar) c.restore();
}

function drawDamage(c: Ctx, h: number, t: number): void {
  const crack = (pts: number[]) => {
    c.beginPath();
    c.moveTo(pts[0] ?? 0, pts[1] ?? 0);
    for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i] ?? 0, pts[i + 1] ?? 0);
    c.lineWidth = 1.6;
    c.strokeStyle = '#3a4152';
    c.stroke();
  };
  if (h < 0.8) {
    crack([-26, -29, -21, -24, -23, -20, -16, -15, -18, -11]);
    crack([-21, -24, -15, -25]);
  }
  if (h < 0.5) {
    const dg = c.createRadialGradient(18, 17, 1, 18, 17, 8);
    dg.addColorStop(0, 'rgba(60,70,90,0.45)');
    dg.addColorStop(1, 'rgba(60,70,90,0)');
    c.fillStyle = dg;
    c.fillRect(8, 8, 20, 18);
    c.beginPath();
    c.arc(18, 17, 6, Math.PI * 0.9, Math.PI * 1.6);
    c.lineWidth = 1.2;
    c.strokeStyle = 'rgba(255,255,255,0.8)';
    c.stroke();
    crack([27, -4, 20, 0, 23, 5, 17, 9]);
    // a plaster over the corner
    c.save();
    c.translate(-19, 16);
    c.rotate(0.6);
    fillRR(c, -7, -2.5, 14, 5, 2, '#f2c9a0', '#a87a52', 1);
    c.rotate(-1.2);
    fillRR(c, -7, -2.5, 14, 5, 2, '#f2c9a0', '#a87a52', 1);
    c.restore();
  }
  if (h < 0.25) {
    crack([-6, DOOR_Y - 10, -2, DOOR_Y - 3, -7, DOOR_Y + 2, -1, DOOR_Y + 9]);
    for (let i = 0; i < 3; i++) {
      const ph = (t * 0.6 + i / 3) % 1;
      drawGlow(c, tintedGlow('#2a2a33'), 12 + i * 5 + Math.sin(ph * 6) * 3, -36 - ph * 24, 6 + ph * 8, (1 - ph) * 0.55);
    }
  }
}

function drawPips(c: Ctx, x: number, y: number, h: number, t: number): void {
  const full = clamp(Math.ceil(h * 3 - 1e-6), 0, 3);
  for (let i = 0; i < 3; i++) {
    const px = x + (i - 1) * 21;
    const on = i < full;
    const bob = on ? Math.sin(t * 4 + i) * 0.8 : 0;
    fillRR(c, px - 8.5, y - 4.5 + bob, 17, 9, 4.5, on ? '#ff4d6d' : 'rgba(30,22,40,0.75)', on ? '#7a1430' : '#5a4a66', 2);
    if (on) fillRR(c, px - 6, y - 3 + bob, 7, 2.6, 1.3, 'rgba(255,255,255,0.75)');
  }
}

function drawScanBeam(c: Ctx, a: number, t: number): void {
  const len = 165, half = 0.32;
  const g = c.createRadialGradient(0, DOOR_Y - 4, 4, 0, DOOR_Y - 4, len);
  const flick = 0.9 + Math.sin(t * 13) * 0.05;
  g.addColorStop(0, `rgba(255,248,200,${(0.42 * flick).toFixed(3)})`);
  g.addColorStop(0.6, 'rgba(255,240,170,0.16)');
  g.addColorStop(1, 'rgba(255,240,170,0)');
  c.beginPath();
  c.moveTo(0, DOOR_Y - 4);
  c.arc(0, DOOR_Y - 4, len, a - half, a + half);
  c.closePath();
  c.fillStyle = g;
  c.fill();
}

function drawSteam(c: Ctx, t: number, k: number): void {
  const img = glowSprite();
  for (let i = 0; i < 4; i++) {
    const ph = (t * 1.6 + i / 4) % 1;
    drawGlow(c, img, -15 + i * 10 + Math.sin(ph * 5 + i) * 2.5, -36 - ph * 24, 5 + ph * 9, (1 - ph) * 0.75 * k);
  }
}

function drawSuds(c: Ctx, t: number): void {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + t * 2.2;
    const r = 4 + ((i * 5) % 4) * 1.3;
    const x = Math.cos(a) * 34, y = 22 + Math.sin(a) * 9;
    circle(c, x, y, r, 'rgba(255,255,255,0.92)', 'rgba(120,190,230,0.9)', 1.2);
    circle(c, x - r * 0.35, y - r * 0.35, r * 0.3, '#ffffff');
  }
}

function drawStars(c: Ctx, t: number): void {
  for (let i = 0; i < 3; i++) {
    const a = t * 4 + (i * TAU) / 3;
    const x = Math.cos(a) * 20, y = -44 + Math.sin(a) * 5;
    c.beginPath();
    starPath(c, x, y, 5, 0.45, t * 3);
    c.fillStyle = '#ffe066';
    c.fill();
    c.lineWidth = 1.4;
    c.strokeStyle = '#a8740e';
    c.stroke();
  }
}

function drawZzz(c: Ctx, t: number): void {
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.45 + i / 3) % 1;
    const x = 16 + ph * 14 + Math.sin(ph * 6) * 3, y = -36 - ph * 30;
    const s = 4 + ph * 5;
    const a = Math.sin(ph * Math.PI);
    c.globalAlpha = a;
    circle(c, x, y, s + 3.5, 'rgba(210,240,255,0.35)', 'rgba(150,200,240,0.7)', 1);
    c.beginPath();
    c.moveTo(x - s / 2, y - s / 2);
    c.lineTo(x + s / 2, y - s / 2);
    c.lineTo(x - s / 2, y + s / 2);
    c.lineTo(x + s / 2, y + s / 2);
    c.lineWidth = 2;
    c.strokeStyle = '#2f4a6a';
    c.stroke();
    c.globalAlpha = 1;
  }
}

function drawLint(c: Ctx, t: number): void {
  for (let i = 0; i < 3; i++) {
    const ph = (t * 0.5 + i / 3) % 1;
    const x = 20 + ph * 16 + Math.sin(ph * 7 + i) * 2, y = -30 - ph * 20;
    c.globalAlpha = (1 - ph) * 0.85;
    circle(c, x, y, 3 + ph * 2, '#e6e1da');
    circle(c, x + 2.5, y + 1, 2.4 + ph * 1.5, '#d9d3cb');
    circle(c, x - 2, y + 1.2, 2 + ph, '#efebe6');
    c.globalAlpha = 1;
  }
}

export type MachineIconMood = 'idle' | 'angry' | 'asleep' | 'stunned' | 'charge';

/** Static machine for logos and HUD; size ≈ overall height. */
export function drawMachineIcon(c: Ctx, x: number, y: number, size: number, mood: MachineIconMood = 'idle', t = 0.4): void {
  const k = size / 66;
  const state: MachineState = mood === 'angry' ? 'chase' : mood === 'asleep' ? 'asleep' : mood === 'stunned' ? 'stunned' : mood === 'charge' ? 'charge' : 'idle';
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  drawMachine(c, { kind: 'washer', x: 0, y: 4, angle: Math.PI / 2, state, stateT: 0.6, t, rage: mood === 'angry' ? 0.4 : 0 });
  c.restore();
}
