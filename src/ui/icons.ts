// Small vector icons the UI draws itself. The art module will provide richer versions of some of them.
// TODO(integrate): use art.drawSockIcon / art.drawMachineIcon / art.drawNose / art.drawHands / art.drawPizzaSlice
// once src/art exports them (feat/art); these are the fallbacks with the same signatures.
import type { AchievementId } from '../contracts';
import { C, highContrast } from './theme';

type Ctx = CanvasRenderingContext2D;

function outlineStroke(ctx: Ctx, w: number): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = highContrast() ? w * 1.6 : w;
  ctx.strokeStyle = highContrast() ? '#000' : 'rgba(40, 10, 30, 0.85)';
  ctx.stroke();
}

/** The pink hero sock (or its twin when `twin`), centred at (x, y), `size` tall. */
export function drawSockIcon(ctx: Ctx, x: number, y: number, size: number, opts: { twin?: boolean; angle?: number; eyes?: boolean; blink?: boolean } = {}): void {
  const u = size / 100;
  ctx.save();
  ctx.translate(x, y);
  if (opts.angle) ctx.rotate(opts.angle);
  if (opts.twin) ctx.scale(-1, 1);
  ctx.scale(u, u);
  // body
  ctx.beginPath();
  ctx.moveTo(-22, -40);
  ctx.lineTo(20, -40);
  ctx.lineTo(20, 8);
  ctx.quadraticCurveTo(20, 17, 31, 19);
  ctx.lineTo(37, 21);
  ctx.quadraticCurveTo(53, 25, 51, 37);
  ctx.quadraticCurveTo(49, 49, 33, 49);
  ctx.lineTo(-6, 49);
  ctx.quadraticCurveTo(-25, 49, -24, 29);
  ctx.closePath();
  const g = ctx.createLinearGradient(-24, 0, 50, 0);
  g.addColorStop(0, opts.twin ? '#ff96c9' : '#ff7fbf');
  g.addColorStop(1, opts.twin ? '#ffb8da' : '#ff9fd0');
  ctx.fillStyle = g;
  ctx.fill();
  outlineStroke(ctx, 4);
  // toe and heel patches
  ctx.fillStyle = 'rgba(217, 70, 143, 0.55)';
  ctx.beginPath();
  ctx.moveTo(38, 21);
  ctx.quadraticCurveTo(53, 25, 51, 37);
  ctx.quadraticCurveTo(49, 49, 33, 49);
  ctx.quadraticCurveTo(40, 36, 38, 21);
  ctx.fill();
  // cuff
  ctx.beginPath();
  ctx.moveTo(-25, -50);
  ctx.lineTo(23, -50);
  ctx.lineTo(23, -32);
  ctx.lineTo(-25, -32);
  ctx.closePath();
  ctx.fillStyle = '#fff6ee';
  ctx.fill();
  outlineStroke(ctx, 4);
  ctx.strokeStyle = 'rgba(200, 170, 180, 0.9)';
  ctx.lineWidth = 2;
  for (let i = -17; i <= 17; i += 8) {
    ctx.beginPath();
    ctx.moveTo(i, -47);
    ctx.lineTo(i, -35);
    ctx.stroke();
  }
  // bear patch on the side
  ctx.fillStyle = '#9a6a4a';
  ctx.beginPath();
  ctx.arc(-6, 22, 10, 0, Math.PI * 2);
  ctx.arc(-14, 13, 4.5, 0, Math.PI * 2);
  ctx.arc(2, 13, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8c9a8';
  ctx.beginPath();
  ctx.ellipse(-6, 26, 5, 3.6, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2a1a14';
  ctx.beginPath();
  ctx.arc(-9.5, 20, 1.6, 0, Math.PI * 2);
  ctx.arc(-2.5, 20, 1.6, 0, Math.PI * 2);
  ctx.arc(-6, 25, 1.8, 0, Math.PI * 2);
  ctx.fill();
  // eyes
  if (opts.eyes !== false) {
    for (const ex of [-9, 7]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      if (opts.blink) ctx.ellipse(ex, -15, 6, 1.5, 0, 0, Math.PI * 2);
      else ctx.ellipse(ex, -15, 6, 8, 0, 0, Math.PI * 2);
      ctx.fill();
      outlineStroke(ctx, 2);
      if (!opts.blink) {
        ctx.fillStyle = '#1b1020';
        ctx.beginPath();
        ctx.arc(ex + 1.5, -13.5, 3.6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(ex + 2.6, -15, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}

export type MachineMood = 'calm' | 'angry' | 'asleep' | 'peek';

/** The washing machine, a front-loader with an eye for a door. */
export function drawMachineIcon(ctx: Ctx, x: number, y: number, size: number, mood: MachineMood = 'calm', t = 0, look = 0): void {
  const u = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  // body
  ctx.beginPath();
  ctx.roundRect?.(-46, -50, 92, 100, 12);
  if (!ctx.roundRect) ctx.rect(-46, -50, 92, 100);
  const g = ctx.createLinearGradient(0, -50, 0, 50);
  g.addColorStop(0, '#f4f7fc');
  g.addColorStop(1, '#c9d2e3');
  ctx.fillStyle = g;
  ctx.fill();
  outlineStroke(ctx, 4);
  // panel
  ctx.fillStyle = '#dfe6f2';
  ctx.fillRect(-42, -46, 84, 18);
  ctx.strokeStyle = 'rgba(40,40,70,0.35)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-42, -27);
  ctx.lineTo(42, -27);
  ctx.stroke();
  // knob and blinking "eyebrow" lights
  ctx.fillStyle = '#8f9ab0';
  ctx.beginPath();
  ctx.arc(-30, -37, 6, 0, Math.PI * 2);
  ctx.fill();
  const angry = mood === 'angry';
  const lit = mood === 'asleep' ? 0.25 : (Math.sin(t * (angry ? 12 : 3)) + 1) / 2;
  ctx.save();
  ctx.translate(14, -37);
  ctx.fillStyle = angry ? `rgba(255, 70, 90, ${0.6 + lit * 0.4})` : `rgba(90, 220, 170, ${0.5 + lit * 0.5})`;
  for (const [dx, rot] of [[-12, angry ? 0.35 : -0.12], [12, angry ? -0.35 : 0.12]] as const) {
    ctx.save();
    ctx.translate(dx, 0);
    ctx.rotate(rot);
    ctx.fillRect(-8, -2.5, 16, 5);
    ctx.restore();
  }
  ctx.restore();
  // door ring
  ctx.beginPath();
  ctx.arc(0, 12, 31, 0, Math.PI * 2);
  ctx.fillStyle = '#aab4c8';
  ctx.fill();
  outlineStroke(ctx, 3);
  // glass (the eye)
  ctx.beginPath();
  ctx.arc(0, 12, 24, 0, Math.PI * 2);
  const gl = ctx.createRadialGradient(-8, 4, 2, 0, 12, 26);
  gl.addColorStop(0, angry ? '#ff9a9a' : '#9fd2ff');
  gl.addColorStop(1, angry ? '#7a1830' : '#24406e');
  ctx.fillStyle = gl;
  ctx.fill();
  if (mood === 'asleep') {
    ctx.strokeStyle = '#0d1b33';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(0, 8, 13, 0.2 * Math.PI, 0.8 * Math.PI);
    ctx.stroke();
  } else {
    const px = Math.cos(look) * 7, py = Math.sin(look) * 5;
    ctx.fillStyle = '#0a0f1e';
    ctx.beginPath();
    ctx.arc(px, 12 + py, angry ? 8 : 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(px + 4, 8 + py, 3, 0, Math.PI * 2);
    ctx.fill();
    // a wash of suds in the drum
    ctx.fillStyle = 'rgba(255,255,255,0.35)';
    ctx.beginPath();
    ctx.ellipse(0, 28, 20, 6, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  // feet
  ctx.fillStyle = '#5a6278';
  ctx.fillRect(-38, 50, 12, 5);
  ctx.fillRect(26, 50, 12, 5);
  ctx.restore();
}

/** The sniff meter's nose; glow 0..1 makes it shine. */
export function drawNose(ctx: Ctx, x: number, y: number, size: number, glow: number): void {
  const u = size / 100;
  ctx.save();
  ctx.translate(x, y);
  if (glow > 0.02) {
    const r = size * (0.55 + glow * 0.5);
    const gr = ctx.createRadialGradient(0, 0, size * 0.1, 0, 0, r);
    gr.addColorStop(0, `rgba(255, 196, 120, ${0.35 + glow * 0.5})`);
    gr.addColorStop(1, 'rgba(255, 150, 90, 0)');
    ctx.fillStyle = gr;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.scale(u, u);
  ctx.beginPath();
  ctx.moveTo(-6, -42);
  ctx.quadraticCurveTo(6, -44, 10, -20);
  ctx.quadraticCurveTo(14, 0, 30, 16);
  ctx.quadraticCurveTo(42, 30, 24, 38);
  ctx.quadraticCurveTo(12, 44, 0, 36);
  ctx.quadraticCurveTo(-12, 44, -24, 38);
  ctx.quadraticCurveTo(-42, 30, -30, 16);
  ctx.quadraticCurveTo(-14, 0, -12, -20);
  ctx.quadraticCurveTo(-12, -40, -6, -42);
  ctx.closePath();
  const warm = Math.min(1, glow);
  ctx.fillStyle = `rgb(${Math.round(236 + warm * 19)}, ${Math.round(190 - warm * 30)}, ${Math.round(160 - warm * 60)})`;
  ctx.fill();
  outlineStroke(ctx, 4);
  ctx.fillStyle = 'rgba(80, 30, 30, 0.75)';
  ctx.beginPath();
  ctx.ellipse(-12, 30, 6, 4, 0.3, 0, Math.PI * 2);
  ctx.ellipse(12, 30, 6, 4, -0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-2, -18, 3, 9, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Two little hands: the head massage. */
export function drawHands(ctx: Ctx, x: number, y: number, size: number, t = 0): void {
  const u = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 22, Math.sin(t * 6 + side) * 3);
    ctx.rotate(side * 0.35);
    ctx.fillStyle = '#ffd2b0';
    ctx.beginPath();
    ctx.ellipse(0, 10, 17, 21, 0, 0, Math.PI * 2);
    ctx.fill();
    outlineStroke(ctx, 3.5);
    for (let i = 0; i < 4; i++) {
      const fx = -12 + i * 8;
      ctx.beginPath();
      ctx.ellipse(fx, -12 - (i === 1 || i === 2 ? 4 : 0), 4.2, 10, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffd2b0';
      ctx.fill();
      outlineStroke(ctx, 3);
    }
    ctx.restore();
  }
  ctx.restore();
}

/** A pizza slice, tip pointing in `angle` (0 = down). */
export function drawPizzaSlice(ctx: Ctx, x: number, y: number, size: number, angle = 0): void {
  const u = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.scale(u, u);
  ctx.beginPath();
  ctx.moveTo(0, 46);
  ctx.lineTo(-38, -30);
  ctx.quadraticCurveTo(0, -50, 38, -30);
  ctx.closePath();
  ctx.fillStyle = '#ffd36b';
  ctx.fill();
  outlineStroke(ctx, 4);
  ctx.beginPath();
  ctx.moveTo(-40, -32);
  ctx.quadraticCurveTo(0, -54, 40, -32);
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#c9803c';
  ctx.stroke();
  ctx.fillStyle = '#d9402e';
  for (const [px, py] of [[-12, -16], [12, -12], [0, 10]] as const) {
    ctx.beginPath();
    ctx.arc(px, py, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

/** A tiny clapperboard; `crossed` draws a red X over it (a used take). */
export function drawClapIcon(ctx: Ctx, x: number, y: number, size: number, state: 'used' | 'current' | 'left'): void {
  const w = size, h = size * 0.78;
  ctx.save();
  ctx.translate(x - w / 2, y - h / 2);
  ctx.globalAlpha *= state === 'used' ? 0.55 : 1;
  ctx.fillStyle = state === 'current' ? '#2a2236' : '#241e2e';
  ctx.fillRect(0, h * 0.3, w, h * 0.7);
  ctx.strokeStyle = state === 'current' ? C.yellow : 'rgba(255,244,230,0.7)';
  ctx.lineWidth = state === 'current' ? 2.2 : 1.5;
  ctx.strokeRect(0, h * 0.3, w, h * 0.7);
  // striped top bar, tilted open
  ctx.save();
  ctx.translate(0, h * 0.28);
  ctx.rotate(state === 'current' ? -0.28 : -0.08);
  ctx.fillStyle = '#f4efe6';
  ctx.fillRect(0, -h * 0.26, w, h * 0.26);
  ctx.fillStyle = '#1b1622';
  for (let i = 0; i < 4; i++) {
    ctx.beginPath();
    const sx = (i * w) / 4;
    ctx.moveTo(sx + w * 0.06, -h * 0.26);
    ctx.lineTo(sx + w * 0.18, -h * 0.26);
    ctx.lineTo(sx + w * 0.1, 0);
    ctx.lineTo(sx - w * 0.02, 0);
    ctx.fill();
  }
  ctx.restore();
  ctx.restore();
  if (state === 'used') {
    ctx.save();
    ctx.strokeStyle = C.red;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x - w * 0.42, y - h * 0.42);
    ctx.lineTo(x + w * 0.42, y + h * 0.48);
    ctx.moveTo(x + w * 0.42, y - h * 0.42);
    ctx.lineTo(x - w * 0.42, y + h * 0.48);
    ctx.stroke();
    ctx.restore();
  }
}

export function drawHeart(ctx: Ctx, x: number, y: number, size: number, color: string = C.pink): void {
  const s = size / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(0, s * 0.9);
  ctx.bezierCurveTo(-s * 1.4, -s * 0.1, -s * 0.8, -s * 1.2, 0, -s * 0.45);
  ctx.bezierCurveTo(s * 0.8, -s * 1.2, s * 1.4, -s * 0.1, 0, s * 0.9);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

export function drawTrophy(ctx: Ctx, x: number, y: number, size: number): void {
  const u = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  ctx.beginPath();
  ctx.moveTo(-30, -40);
  ctx.lineTo(30, -40);
  ctx.quadraticCurveTo(30, 10, 0, 14);
  ctx.quadraticCurveTo(-30, 10, -30, -40);
  ctx.fillStyle = C.yellow;
  ctx.fill();
  outlineStroke(ctx, 4);
  ctx.lineWidth = 7;
  ctx.strokeStyle = C.yellow;
  ctx.beginPath();
  ctx.arc(-30, -24, 13, Math.PI * 0.5, Math.PI * 1.5);
  ctx.moveTo(30, -37);
  ctx.arc(30, -24, 13, -Math.PI * 0.5, Math.PI * 0.5);
  ctx.stroke();
  ctx.fillStyle = '#e0a92a';
  ctx.fillRect(-7, 12, 14, 18);
  ctx.fillRect(-22, 30, 44, 12);
  ctx.restore();
}

export function drawLock(ctx: Ctx, x: number, y: number, size: number): void {
  const u = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  ctx.lineWidth = 10;
  ctx.strokeStyle = '#8d82a0';
  ctx.beginPath();
  ctx.arc(0, -12, 20, Math.PI, 0);
  ctx.lineTo(20, 4);
  ctx.moveTo(-20, 4);
  ctx.lineTo(-20, -12);
  ctx.stroke();
  ctx.fillStyle = '#8d82a0';
  ctx.beginPath();
  ctx.roundRect?.(-32, 0, 64, 44, 8);
  if (!ctx.roundRect) ctx.rect(-32, 0, 64, 44);
  ctx.fill();
  ctx.fillStyle = '#2b2340';
  ctx.beginPath();
  ctx.arc(0, 18, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawStopwatch(ctx: Ctx, x: number, y: number, size: number): void {
  const u = size / 100;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(u, u);
  ctx.fillStyle = '#f4efe6';
  ctx.beginPath();
  ctx.arc(0, 8, 36, 0, Math.PI * 2);
  ctx.fill();
  outlineStroke(ctx, 4);
  ctx.fillStyle = C.mint;
  ctx.fillRect(-8, -40, 16, 10);
  ctx.strokeStyle = '#1b1622';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(0, 8);
  ctx.lineTo(0, -18);
  ctx.moveTo(0, 8);
  ctx.lineTo(16, 16);
  ctx.stroke();
  ctx.restore();
}

function drawStar(ctx: Ctx, x: number, y: number, size: number, color: string): void {
  const r = size / 2;
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const rr = i % 2 ? r * 0.45 : r;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  outlineStroke(ctx, 2.5);
  ctx.restore();
}

function drawKeyCap(ctx: Ctx, x: number, y: number, size: number, label: string): void {
  ctx.save();
  ctx.fillStyle = '#e9e4f2';
  ctx.beginPath();
  ctx.roundRect?.(x - size * 0.36, y - size * 0.36, size * 0.72, size * 0.72, size * 0.12);
  if (!ctx.roundRect) ctx.rect(x - size * 0.36, y - size * 0.36, size * 0.72, size * 0.72);
  ctx.fill();
  outlineStroke(ctx, 2.5);
  ctx.fillStyle = '#1b1622';
  ctx.font = `700 ${Math.round(size * 0.42)}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 1);
  ctx.restore();
}

/** One icon per achievement. */
export function drawAchievementIcon(ctx: Ctx, id: AchievementId, x: number, y: number, size: number, t = 0): void {
  switch (id) {
    case 'first-pair':
      drawSockIcon(ctx, x - size * 0.16, y, size * 0.8, { angle: -0.15 });
      drawSockIcon(ctx, x + size * 0.16, y, size * 0.8, { twin: true, angle: 0.15 });
      break;
    case 'take-four':
      drawClapIcon(ctx, x, y, size * 0.8, 'current');
      break;
    case 'no-pizza':
      drawPizzaSlice(ctx, x, y, size * 0.8, 0.3);
      break;
    case 'no-dependencies':
      drawHands(ctx, x, y + size * 0.05, size * 0.75, t);
      break;
    case 'lint-collector':
      drawStar(ctx, x, y, size * 0.75, C.yellow);
      break;
    case 'ghost-sock':
      ctx.save();
      ctx.globalAlpha *= 0.55;
      drawSockIcon(ctx, x, y, size * 0.85, { blink: true });
      ctx.restore();
      break;
    case 'speed-sock':
      drawStopwatch(ctx, x, y, size * 0.75);
      break;
    case 'dad-won':
      drawTrophy(ctx, x, y, size * 0.8);
      break;
    case 'yes-man':
      drawKeyCap(ctx, x, y, size * 0.9, 'Y');
      break;
    case 'hall-of-socks':
      drawSockIcon(ctx, x - size * 0.24, y + 2, size * 0.62, { angle: -0.2 });
      drawSockIcon(ctx, x, y - 2, size * 0.62, { twin: true });
      drawSockIcon(ctx, x + size * 0.24, y + 2, size * 0.62, { angle: 0.2 });
      break;
  }
}
