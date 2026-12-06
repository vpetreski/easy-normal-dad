// The art gallery (art.html): every drawable, animated, for visual review. Also exposes window.__artBench.
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import type { Furniture, FurnitureKind, LightDef, MachinePose, MachineState, ParticleKind, PickupKind, RoomTheme, SockPose, Take } from '../contracts';
import { COLS, ROOM_X, ROOM_Y, ROWS, TILE, VIEW_H, VIEW_W } from '../contracts';
import {
  art, drawDoor, drawHands, drawMachineIcon, drawNose, drawPizzaSlice, drawPuddle, drawRadiator, drawSockIcon, PARTICLE_KINDS,
} from './index';

type Draw = (c: CanvasRenderingContext2D, t: number) => void;
interface Section {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  draw: Draw;
}

const sections: Section[] = [];
const dpr = Math.min(3, window.devicePixelRatio || 1);
const params = new URLSearchParams(location.search);
const frozen = params.has('t') ? Number(params.get('t')) : null;

document.body.style.cssText = 'margin:0;background:#15121c;color:#efe9f7;font:15px Fredoka,system-ui,sans-serif';
const wrap = document.createElement('div');
wrap.style.cssText = 'max-width:1280px;margin:0 auto;padding:0 0 40px';
document.body.appendChild(wrap);

function heading(text: string, sub?: string): void {
  const h = document.createElement('h2');
  h.textContent = text;
  h.style.cssText = 'margin:28px 16px 8px;font-weight:700;font-size:22px;color:#ffb3d4';
  wrap.appendChild(h);
  if (sub) {
    const p = document.createElement('p');
    p.textContent = sub;
    p.style.cssText = 'margin:0 16px 10px;color:#a99cbc';
    wrap.appendChild(p);
  }
}

function section(title: string, w: number, h: number, draw: Draw, sub?: string): void {
  heading(title, sub);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  canvas.style.cssText = `display:block;width:${w}px;height:${h}px;border-radius:10px`;
  wrap.appendChild(canvas);
  const ctx = canvas.getContext('2d', { alpha: false })!;
  sections.push({ canvas, ctx, w, h, draw });
}

function label(c: CanvasRenderingContext2D, text: string, x: number, y: number, color = '#cbbfe0'): void {
  c.font = '600 13px Fredoka, system-ui, sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = color;
  c.fillText(text, x, y);
}

function panel(c: CanvasRenderingContext2D, w: number, h: number, a = '#2a2436', b = '#1c1826'): void {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, a);
  g.addColorStop(1, b);
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}

function lightPanel(c: CanvasRenderingContext2D, w: number, h: number): void {
  panel(c, w, h, '#e9e2d6', '#d6ccbd');
}

const sock = (o: Partial<SockPose>): SockPose => ({
  x: 0, y: 0, angle: 0, vx: 0, vy: 0, t: 0, dashing: false, hidden: false, scared: 0, caught: false, variant: 'hero', ...o,
});
const machine = (o: Partial<MachinePose>): MachinePose => ({ kind: 'washer', x: 0, y: 0, angle: Math.PI / 2, state: 'idle', stateT: 0, t: 0, rage: 0, ...o });

// ───────────────────────────── the sock

section('The sock', 1280, 230, (c, t) => {
  lightPanel(c, 1280, 230);
  // a sock that walks and stops: shows the squash on stop
  const cyc = t % 2.4;
  const moving = cyc < 1.1;
  const sx = 70 + (moving ? (cyc / 1.1) * 40 : 40);
  const cells: [string, SockPose][] = [
    ['walk + stop squash', sock({ x: sx, y: 110, t, vx: moving ? 200 : 0 })],
    ['idle', sock({ x: 230, y: 110, t })],
    ['walk', sock({ x: 350, y: 110, t, vx: 210 })],
    ['walk left', sock({ x: 470, y: 110, t, vx: -210, angle: Math.PI })],
    ['dash', sock({ x: 600, y: 110, t, vx: 560, vy: -160, dashing: true, angle: -0.28 })],
    ['scared', sock({ x: 720, y: 110, t, scared: 1 })],
    ['hidden', sock({ x: 840, y: 116, t, hidden: true })],
    ['caught', sock({ x: 960, y: 110, t, caught: true })],
    ['happy', sock({ x: 1080, y: 110, t, happy: true })],
    ['pair', sock({ x: 1200, y: 110, t: t + 0.4, variant: 'pair', angle: Math.PI })],
  ];
  for (const [name, p] of cells) {
    if (name === 'hidden') {
      // a couch skirt above, so the toe peeks out from under something
      c.fillStyle = '#140a1a';
      c.fillRect(p.x - 40, p.y - 34, 80, 26);
      c.fillStyle = '#c45a6a';
      c.fillRect(p.x - 44, p.y - 56, 88, 26);
    }
    art.drawSock(c, p);
    label(c, name, p.x, 200, '#5a4a66');
  }
});

section('The pair, the reunion and the icons', 1280, 200, (c, t) => {
  lightPanel(c, 1280, 200);
  art.drawSock(c, sock({ x: 120, y: 100, t, variant: 'pair', happy: true, angle: Math.PI }));
  label(c, 'pair happy', 120, 180, '#5a4a66');
  const a = t * 2.2;
  art.drawSock(c, sock({ x: 330 + Math.cos(a) * 34, y: 96 + Math.sin(a) * 10, t, happy: true, angle: -Math.sin(a) > 0 ? 0 : Math.PI }));
  art.drawSock(c, sock({ x: 330 - Math.cos(a) * 34, y: 96 - Math.sin(a) * 10, t: t + 0.2, happy: true, variant: 'pair', angle: Math.sin(a) > 0 ? 0 : Math.PI }));
  label(c, 'reunion spin', 330, 180, '#5a4a66');
  art.drawSock(c, sock({ x: 520, y: 100, t, scared: 0.45, vx: 120 }));
  label(c, 'a bit scared, walking', 520, 180, '#5a4a66');
  drawSockIcon(c, 700, 92, 70);
  drawSockIcon(c, 790, 92, 70, 'pair');
  label(c, 'drawSockIcon', 745, 180, '#5a4a66');
  drawSockIcon(c, 900, 100, 28);
  drawSockIcon(c, 940, 100, 40);
  label(c, 'HUD sizes', 920, 180, '#5a4a66');
  art.drawSock(c, sock({ x: 1080, y: 100, t, vx: 0, vy: -220, angle: -Math.PI / 2 }));
  art.drawSock(c, sock({ x: 1180, y: 100, t, vx: 0, vy: -600, dashing: true, angle: -Math.PI / 2 }));
  label(c, 'walk up / dash up', 1130, 180, '#5a4a66');
});

section('Close-up (x2.6): sock faces', 1280, 300, (c, t) => {
  lightPanel(c, 1280, 300);
  const faces: [string, Partial<SockPose>][] = [
    ['idle', {}], ['scared', { scared: 1 }], ['caught', { caught: true }], ['happy', { happy: true }], ['pair', { variant: 'pair', angle: Math.PI }],
  ];
  faces.forEach(([name, o], i) => {
    c.save();
    c.translate(128 + i * 256, 150);
    c.scale(2.6, 2.6);
    art.drawSock(c, sock({ x: 0, y: 0, t: t + i * 0.37, ...o }));
    c.restore();
    label(c, name, 128 + i * 256, 282, '#5a4a66');
  });
});

section('Close-up (x2.2): machine faces', 1280, 300, (c, t) => {
  panel(c, 1280, 300, '#3b4a5c', '#253140');
  const looks: [string, Partial<MachinePose>][] = [
    ['patrol', { state: 'patrol' }], ['chase', { state: 'chase', rage: 0.5 }], ['charge', { state: 'charge', stateT: t % 0.9 }],
    ['asleep', { state: 'asleep' }], ['dryer', { kind: 'dryer', state: 'patrol' }],
  ];
  looks.forEach(([name, o], i) => {
    c.save();
    c.translate(128 + i * 256, 150);
    c.scale(2.2, 2.2);
    art.drawMachine(c, machine({ x: 0, y: 0, t, angle: 0.9, ...o }));
    c.restore();
    label(c, name, 128 + i * 256, 285);
  });
});

// ───────────────────────────── the machines

const STATES: MachineState[] = ['idle', 'patrol', 'chase', 'search', 'charge', 'spin', 'stunned', 'asleep'];
section('The washing machine', 1280, 520, (c, t) => {
  panel(c, 1280, 520, '#3b4a5c', '#253140');
  STATES.forEach((s, i) => {
    const x = 80 + i * 160;
    const st = s === 'charge' ? t % 0.9 : t % 4;
    art.drawMachine(c, machine({ x, y: 130, t, state: s, stateT: st, angle: s === 'search' ? Math.PI / 2 : Math.sin(t) * 0.8 + 0.4 }));
    label(c, s, x, 205);
  });
  [1, 0.55, 0.15].forEach((h, i) => {
    const x = 120 + i * 230;
    art.drawMachine(c, machine({ x, y: 380, t, state: 'chase', boss: true, health: h, rage: 1 - h, angle: 0.3 }));
    label(c, `boss, health ${h}`, x, 490);
  });
  const dry: MachineState[] = ['patrol', 'chase', 'charge', 'asleep'];
  dry.forEach((s, i) => {
    const x = 800 + i * 130;
    art.drawMachine(c, machine({ kind: 'dryer', x, y: 390, t, state: s, stateT: s === 'charge' ? t % 0.9 : 1, angle: 0.6 }));
    label(c, `dryer ${s}${s === 'asleep' ? ' (never)' : ''}`, x, 490);
  });
});

section('Rage 0 → 1 (chase)', 1280, 200, (c, t) => {
  panel(c, 1280, 200, '#3b4a5c', '#253140');
  for (let i = 0; i < 6; i++) {
    const x = 110 + i * 212;
    art.drawMachine(c, machine({ x, y: 96, t, state: 'chase', rage: i / 5, angle: Math.PI / 2 }));
    label(c, `rage ${(i / 5).toFixed(1)}`, x, 180);
  }
});

// ───────────────────────────── rooms: every furniture kind in every theme

function borderWalls(extra: [number, number, boolean][] = []): boolean[][] {
  const w = Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, q) => r === 0 || r === ROWS - 1 || q === 0 || q === COLS - 1));
  for (const [q, r, v] of extra) {
    const row = w[r];
    if (row) row[q] = v;
  }
  return w;
}

const F = (kind: FurnitureKind, x: number, y: number, w: number, h: number, rot: 0 | 90 | 180 | 270 = 0, hideable = false): Furniture => ({
  kind, x, y, w, h, rot, solid: kind !== 'rug', hideable,
});

const ROOM_FURNITURE: Furniture[] = [
  F('rug', 19, 4, 5, 3),
  F('rug', 12, 10, 5, 2),
  F('washer-idle', 1, 1, 1, 1),
  F('dryer-idle', 2, 1, 1, 1),
  F('shelf', 3, 1, 2, 1),
  F('cabinet', 5, 1, 2, 1),
  F('bookshelf', 7, 1, 2, 1),
  F('shoe-rack', 9, 1, 2, 1),
  F('radiator', 11, 1, 2, 1),
  F('toy-box', 13, 1, 1, 1),
  F('plant', 14, 1, 1, 1),
  F('lamp', 15, 1, 1, 1),
  F('door', 17, 0, 1, 1),
  F('monitor-desk', 19, 1, 3, 2, 0, true),
  F('pizza-box', 22, 1, 1, 1),
  F('office-chair', 20, 3, 1, 1),
  F('bed', 1, 4, 2, 3, 0, true),
  F('couch', 4, 4, 3, 2, 0, true),
  F('desk', 8, 4, 2, 2, 0, true),
  F('office-chair', 8, 6, 1, 1, 180),
  F('laundry-basket', 11, 4, 1, 1),
  F('ironing-board', 13, 4, 3, 1),
  F('duvet-booth', 16, 4, 2, 2, 0, true),
  F('bed', 1, 9, 3, 2, 90, true),
  F('couch', 5, 8, 2, 3, 270, true),
  F('bookshelf', 8, 8, 1, 3, 90),
  F('desk', 10, 8, 2, 2, 180, true),
  F('plant', 23, 1, 1, 1),
];
const ROOM_WALLS = borderWalls([
  [17, 0, false],
  [18, 9, true], [18, 10, true], [18, 11, true], [19, 9, true], [20, 9, true],
]);
const PICKUPS: PickupKind[] = ['coin', 'button', 'brick', 'pick', 'massage', 'pizza', 'pair'];

function drawRoom(c: CanvasRenderingContext2D, theme: RoomTheme, t: number, walls = ROOM_WALLS, furniture = ROOM_FURNITURE): void {
  c.fillStyle = '#0d0b12';
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  art.drawFloor(c, theme, walls, t);
  for (const f of furniture) art.drawFurniture(c, f, theme, t);
}

const THEMES: RoomTheme[] = ['laundry', 'hallway', 'kids', 'office', 'spin'];
for (const theme of THEMES) {
  section(`Room: ${theme}`, 1280, 720, (c, t) => {
    drawRoom(c, theme, t);
    PICKUPS.forEach((k, i) => art.drawPickup(c, { kind: k, x: ROOM_X + (19.5 + (i % 4) * 1.2) * TILE, y: ROOM_Y + (10.5 + Math.floor(i / 4) * 1.2) * TILE, t, lit: true }));
    art.drawSock(c, sock({ x: ROOM_X + 14 * TILE, y: ROOM_Y + 7.5 * TILE, t, vx: Math.sin(t) * 150, angle: Math.sin(t) > 0 ? 0 : Math.PI }));
    art.drawMachine(c, machine({ x: ROOM_X + 22 * TILE, y: ROOM_Y + 8 * TILE, t, state: 'patrol', angle: Math.PI }));
    c.font = '700 22px Fredoka, system-ui, sans-serif';
    c.textAlign = 'left';
    c.fillStyle = '#ffffff';
    c.fillText(`${theme}`, 22, 26);
  }, theme === 'laundry' ? 'Every FurnitureKind on every theme floor, with walls, a wall door, rotations (bottom row) and hideable gaps. Rugs are flat.' : undefined);
}

// ───────────────────────────── lit scenes (lighting + film look + particles)

const litParticles = art.createParticles();
let lastEmit = 0;

interface Scene {
  theme: RoomTheme;
  darkness: number;
  lights: (t: number) => LightDef[];
  furniture: Furniture[];
  walls: boolean[][];
  machines: (t: number) => MachinePose[];
}

const LIT_WALLS = borderWalls([[12, 0, false], [8, 5, true], [8, 6, true], [8, 7, true], [8, 8, true], [17, 6, true], [18, 6, true], [19, 6, true], [20, 6, true]]);
const OFFICE: Scene = {
  theme: 'office',
  darkness: 0.72,
  walls: LIT_WALLS,
  furniture: [
    F('rug', 10, 7, 5, 3),
    F('monitor-desk', 2, 1, 3, 2, 0, true),
    F('office-chair', 3, 3, 1, 1),
    F('lamp', 6, 1, 1, 1),
    F('bookshelf', 9, 1, 2, 1),
    F('pizza-box', 14, 2, 1, 1),
    F('desk', 21, 1, 3, 2, 0, true),
    F('couch', 2, 9, 3, 2, 0, true),
    F('plant', 23, 11, 1, 1),
    F('door', 12, 0, 1, 1),
    F('cabinet', 17, 7, 2, 1),
    F('duvet-booth', 21, 9, 2, 2, 0, true),
  ],
  lights: (t) => [
    { x: 6.5, y: 1.4, radius: 4.5, color: '#ffc46b', intensity: 0.95, kind: 'lamp', flicker: 0.2 },
    { x: 3.5, y: 1.6, radius: 3.4, color: '#3cff9a', intensity: 0.7, kind: 'monitor' },
    { x: 1.2, y: 12.5, radius: 9, color: '#9cc8ff', intensity: 0.95, kind: 'torch', angle: -0.5 + Math.sin(t * 0.8) * 0.45, spread: 0.8 },
    { x: 22.5, y: 1.5, radius: 3.5, color: '#ffd28a', intensity: 0.6, kind: 'window' },
  ],
  machines: (t) => [
    machine({ x: ROOM_X + 15 * TILE, y: ROOM_Y + 4.5 * TILE, t, state: 'search', stateT: t, angle: Math.PI * 0.75 }),
    machine({ x: ROOM_X + 20 * TILE, y: ROOM_Y + 11 * TILE, t, state: 'asleep' }),
    machine({ kind: 'dryer', x: ROOM_X + 6 * TILE, y: ROOM_Y + 7 * TILE, t, state: 'chase', angle: 0.4 }),
  ],
};
const SPIN: Scene = {
  theme: 'spin',
  darkness: 0.7,
  walls: borderWalls([[24, 6, false]]),
  furniture: [
    F('washer-idle', 1, 1, 1, 1),
    F('dryer-idle', 2, 1, 1, 1),
    F('shelf', 4, 1, 3, 1),
    F('laundry-basket', 8, 1, 1, 1),
    F('radiator', 12, 1, 3, 1),
    F('ironing-board', 17, 2, 3, 1),
    F('cabinet', 21, 1, 2, 1),
    F('laundry-basket', 2, 10, 1, 1),
    F('rug', 10, 9, 4, 2),
    F('lamp', 23, 11, 1, 1),
    F('plant', 1, 12, 1, 1),
    F('toy-box', 6, 11, 1, 1),
  ],
  lights: () => [
    { x: 23.5, y: 11.3, radius: 5, color: '#ffbf6b', intensity: 0.9, kind: 'lamp', flicker: 0.5 },
    { x: 13.5, y: 1.2, radius: 6, color: '#7fb8ff', intensity: 0.6, kind: 'window' },
  ],
  machines: (t) => [
    machine({ x: ROOM_X + 12 * TILE, y: ROOM_Y + 6 * TILE, t, state: (t % 4) < 1.2 ? 'charge' : (t % 4) < 2.2 ? 'spin' : 'chase', stateT: t % 4, rage: 0.7, boss: true, health: 0.55, angle: -1.2 }),
  ],
};

function renderScene(c: CanvasRenderingContext2D, s: Scene, t: number, withParticles: boolean): void {
  drawRoom(c, s.theme, t, s.walls, s.furniture);
  PICKUPS.forEach((k, i) => art.drawPickup(c, { kind: k, x: ROOM_X + (10 + i * 1.3) * TILE, y: ROOM_Y + 11.5 * TILE, t, lit: i % 3 !== 2 }));
  const sx = ROOM_X + (13 + Math.sin(t * 0.9) * 4) * TILE, sy = ROOM_Y + 8 * TILE;
  art.drawSock(c, sock({ x: sx, y: sy, t, vx: Math.cos(t * 0.9) * 180, angle: Math.cos(t * 0.9) > 0 ? 0 : Math.PI, scared: 0.4 }));
  for (const m of s.machines(t)) art.drawMachine(c, m);
  if (withParticles) litParticles.draw(c);
  art.drawLighting(c, s.lights(t), s.darkness, t, { x: sx, y: sy });
  art.drawFilmLook(c, t, 1);
}

section('Lit: the home office at night', 1280, 720, (c, t) => renderScene(c, OFFICE, t, true),
  'drawLighting (half-res darkness with destination-out holes + additive tint): a flickering lamp, a green monitor, a sweeping blue phone torch, a window, the sock glow; then drawFilmLook. The washer searches with its scan beam, another sleeps, the dryer chases.');
section('Lit: Spin Cycle (boss at night)', 1280, 720, (c, t) => {
  renderScene(c, SPIN, t, true);
  if (t - lastEmit > 0.12) {
    lastEmit = t;
    const bx = ROOM_X + 12 * TILE, by = ROOM_Y + 6 * TILE;
    litParticles.emit('suds', bx + Math.sin(t * 3) * 30, by + 34, 2);
    litParticles.emit('steam', bx, by - 40, 1);
    litParticles.emit('water', bx, by + 10, 2, { angle: -Math.PI / 2, spread: 1.8 });
  }
  litParticles.update(1 / 60);
});

// ───────────────────────────── pickups

section('Pickups (lit, then in the dark)', 1280, 200, (c, t) => {
  panel(c, 1280, 200, '#2f3a48', '#1e2632');
  PICKUPS.forEach((k, i) => {
    const x = 110 + i * 170;
    art.drawPickup(c, { kind: k, x, y: 62, t, lit: true });
    art.drawPickup(c, { kind: k, x, y: 140, t, lit: false });
    label(c, k, x, 185);
  });
});

// ───────────────────────────── clapperboard

const CLAP: number[] = [0.12, 0.26, 0.44, 0.5, 0.56, 0.8, 0.93, -1];
section('Clapperboard (progress 0.12, 0.26, 0.44, 0.50 snap, 0.56, 0.80, 0.93, live)', 1280, 360, (c, t) => {
  CLAP.forEach((p, i) => {
    const cx = (i % 4) * 320, cy = Math.floor(i / 4) * 180;
    c.save();
    c.beginPath();
    c.rect(cx, cy, 320, 180);
    c.clip();
    c.translate(cx, cy);
    c.scale(0.25, 0.25);
    drawRoom(c, 'kids', t);
    const prog = p < 0 ? (t / 3.2) % 1 : p;
    art.drawClapperboard(c, ((i % 4) + 1) as Take, prog, i < 4 ? '3' : '5');
    c.restore();
    label(c, p < 0 ? `live ${((t / 3.2) % 1).toFixed(2)}` : p.toFixed(2), cx + 290, cy + 170, '#ffffff');
  });
});

section('Clapperboard at the snap (progress 0.5), full size', 1280, 720, (c, t) => {
  drawRoom(c, 'laundry', t);
  art.drawClapperboard(c, 4, 0.5, '1');
});

// ───────────────────────────── particles

const pool = art.createParticles();
let pLast = 0;
section('Particles (pooled, cap 600)', 1280, 260, (c, t) => {
  panel(c, 1280, 260, '#33405a', '#222a3c');
  if (t - pLast > 0.2) {
    pLast = t;
    PARTICLE_KINDS.forEach((k: ParticleKind, i) => {
      const x = 64 + i * 128;
      const opts = k === 'confetti' || k === 'pepperoni' || k === 'water' ? { angle: -Math.PI / 2, spread: 1.2 } : undefined;
      pool.emit(k, x, k === 'confetti' || k === 'pepperoni' || k === 'water' ? 170 : 150, k === 'confetti' ? 6 : 3, opts);
    });
  }
  pool.update(1 / 60);
  pool.draw(c);
  PARTICLE_KINDS.forEach((k, i) => label(c, k, 64 + i * 128, 238));
  label(c, `live: ${pool.count}`, 1220, 18, '#ffffff');
});

// ───────────────────────────── extras

section('Extras for the UI and the finale', 1280, 330, (c, t) => {
  lightPanel(c, 1280, 330);
  const moods = ['idle', 'angry', 'asleep', 'stunned', 'charge'] as const;
  moods.forEach((m, i) => {
    drawMachineIcon(c, 70 + i * 90, 70, 64, m, t);
    label(c, `icon ${m}`, 70 + i * 90, 130, '#5a4a66');
  });
  [0, 0.5, 1].forEach((g, i) => {
    drawNose(c, 560 + i * 80, 66, 44, g);
    label(c, `nose ${g}`, 560 + i * 80, 130, '#5a4a66');
  });
  drawHands(c, 820, 66, 60, t);
  label(c, 'hands', 820, 130, '#5a4a66');
  drawPizzaSlice(c, 920, 66, 50, Math.PI / 2 + Math.sin(t) * 0.3);
  label(c, 'pizza slice', 920, 130, '#5a4a66');
  drawPuddle(c, 1030, 70, 70, t);
  label(c, 'puddle', 1030, 130, '#5a4a66');
  // the door opening
  const open = (Math.sin(t * 1.2) + 1) / 2;
  c.save();
  c.translate(1150 - ROOM_X - 24, 40 - ROOM_Y);
  drawDoor(c, { kind: 'door', x: 0, y: 0, w: 1, h: 1, solid: true, hideable: false }, open, 'hallway');
  c.restore();
  c.save();
  c.translate(1210 - ROOM_X - 24, 40 - ROOM_Y);
  drawDoor(c, { kind: 'door', x: 0, y: 0, w: 1, h: 1, solid: true, hideable: false, rot: 90 }, open, 'hallway');
  c.restore();
  label(c, `drawDoor open ${open.toFixed(2)}`, 1180, 130, '#5a4a66');
  [0, 0.34, 0.67, 1].forEach((b, i) => {
    drawRadiator(c, { x: 60 + i * 180, y: 190, w: 120, h: 70 }, b);
    label(c, `radiator broken ${b}`, 120 + i * 180, 300, '#5a4a66');
  });
  const live = (t * 0.3) % 1.2;
  drawRadiator(c, { x: 820, y: 190, w: 120, h: 70 }, Math.min(1, live));
  label(c, `live ${Math.min(1, live).toFixed(2)}`, 880, 300, '#5a4a66');
});

// ───────────────────────────── loop

const t0 = performance.now();
function render(t: number): void {
  for (const s of sections) {
    s.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    s.ctx.globalAlpha = 1;
    s.ctx.globalCompositeOperation = 'source-over';
    s.draw(s.ctx, t);
  }
}
function frame(now: number): void {
  render((now - t0) / 1000);
  requestAnimationFrame(frame);
}
void document.fonts.ready.then(() => {
  if (frozen === null) {
    requestAnimationFrame(frame);
    return;
  }
  // ?t=SECONDS renders one still at that time, after 2 s of simulated frames so particles are in flight
  for (let i = 120; i >= 0; i--) render(Math.max(0, frozen - i / 60));
  window.__artFrozen = true;
});

// ───────────────────────────── benchmark: one full room, n frames, offscreen

declare global {
  interface Window {
    __artBench?: (n?: number, scale?: number) => { frames: number; msPerFrame: number; scale: number };
    __artReady?: boolean;
    __artFrozen?: boolean;
    __artBenchParts?: (n?: number, scale?: number) => Record<string, number>;
  }
}

const BENCH_FURNITURE = OFFICE.furniture.slice(0, 12);
window.__artBench = (n = 600, scale = 1) => {
  const cv = document.createElement('canvas');
  cv.width = Math.round(VIEW_W * scale);
  cv.height = Math.round(VIEW_H * scale);
  const c = cv.getContext('2d', { alpha: false })!;
  const parts = art.createParticles();
  const run = (frames: number, tStart: number) => {
    for (let i = 0; i < frames; i++) {
      const t = tStart + i / 60;
      c.setTransform(scale, 0, 0, scale, 0, 0);
      c.fillStyle = '#0d0b12';
      c.fillRect(0, 0, VIEW_W, VIEW_H);
      art.drawFloor(c, OFFICE.theme, OFFICE.walls, t);
      for (const f of BENCH_FURNITURE) art.drawFurniture(c, f, OFFICE.theme, t);
      const sx = ROOM_X + (13 + Math.sin(t) * 4) * TILE, sy = ROOM_Y + 8 * TILE;
      art.drawSock(c, sock({ x: sx, y: sy, t, vx: Math.cos(t) * 180 }));
      for (const m of OFFICE.machines(t)) art.drawMachine(c, m);
      if (i % 6 === 0) parts.emit('suds', sx, sy, 4);
      parts.update(1 / 60);
      parts.draw(c);
      art.drawLighting(c, OFFICE.lights(t), OFFICE.darkness, t, { x: sx, y: sy });
      art.drawFilmLook(c, t, 1);
    }
    c.getImageData(0, 0, 1, 1);
  };
  run(30, 0);
  const start = performance.now();
  run(n, 1);
  const ms = performance.now() - start;
  return { frames: n, msPerFrame: ms / n, scale };
};
/** Per-part timing of the bench scene (each part run n times, flushed), for finding hot spots. */
window.__artBenchParts = (n = 200, scale = 1) => {
  const cv = document.createElement('canvas');
  cv.width = Math.round(VIEW_W * scale);
  cv.height = Math.round(VIEW_H * scale);
  const c = cv.getContext('2d', { alpha: false })!;
  c.setTransform(scale, 0, 0, scale, 0, 0);
  const sx = ROOM_X + 13 * TILE, sy = ROOM_Y + 8 * TILE;
  const parts: Record<string, (t: number) => void> = {
    floor: (t) => art.drawFloor(c, OFFICE.theme, OFFICE.walls, t),
    furniture12: (t) => { for (const f of BENCH_FURNITURE) art.drawFurniture(c, f, OFFICE.theme, t); },
    machines3: (t) => { for (const m of OFFICE.machines(t)) art.drawMachine(c, m); },
    sock: (t) => art.drawSock(c, sock({ x: sx, y: sy, t, vx: 120 })),
    lighting: (t) => art.drawLighting(c, OFFICE.lights(t), OFFICE.darkness, t, { x: sx, y: sy }),
    film: (t) => art.drawFilmLook(c, t, 1),
  };
  const out: Record<string, number> = {};
  for (const [name, fn] of Object.entries(parts)) {
    for (let i = 0; i < 10; i++) fn(i / 60);
    c.getImageData(0, 0, 1, 1);
    const t0b = performance.now();
    for (let i = 0; i < n; i++) fn(1 + i / 60);
    c.getImageData(0, 0, 1, 1);
    out[name] = +((performance.now() - t0b) / n).toFixed(3);
  }
  return out;
};
window.__artReady = true;
