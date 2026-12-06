// Icons for the UI. The sock, the machine, the nose, the hands and the pizza slice come from src/art (the same
// drawings as the game); the UI adds tilt and mirroring around them. Clapperboard, heart, trophy, lock, stopwatch,
// star, key caps and gamepad buttons are drawn here.
import type { AchievementId, InputFrame } from '../contracts';
import * as artIcons from '../art';
import { C, highContrast } from './theme';

type Ctx = CanvasRenderingContext2D;

function outlineStroke(ctx: Ctx, w: number): void {
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = highContrast() ? w * 1.6 : w;
  ctx.strokeStyle = highContrast() ? '#000' : 'rgba(40, 10, 30, 0.85)';
  ctx.stroke();
}

/** The pink hero sock (or its twin when `twin`), centred at (x, y), about `size` tall; `angle` tilts it. */
export function drawSockIcon(ctx: Ctx, x: number, y: number, size: number, opts: { twin?: boolean; angle?: number; eyes?: boolean; blink?: boolean } = {}): void {
  ctx.save();
  ctx.translate(x, y);
  if (opts.angle) ctx.rotate(opts.angle);
  // art.drawSockIcon's size is its body height; ours is the whole figure, cuff to toe
  artIcons.drawSockIcon(ctx, 0, 0, size * 0.9, opts.twin ? 'pair' : 'hero');
  ctx.restore();
}

export type MachineMood = 'calm' | 'angry' | 'asleep' | 'peek' | 'stunned' | 'charge';

/** The washing machine, a front-loader with an eye for a door (art.drawMachineIcon). */
export function drawMachineIcon(ctx: Ctx, x: number, y: number, size: number, mood: MachineMood = 'calm', t = 0, _look = 0): void {
  const m: artIcons.MachineIconMood = mood === 'calm' || mood === 'peek' ? 'idle' : mood;
  artIcons.drawMachineIcon(ctx, x, y, size, m, t);
}

/** The sniff meter's nose; glow 0..1 makes it shine (art.drawNose). */
export function drawNose(ctx: Ctx, x: number, y: number, size: number, glow: number): void {
  artIcons.drawNose(ctx, x, y, size, glow);
}

/** Two little hands: the head massage (art.drawHands). */
export function drawHands(ctx: Ctx, x: number, y: number, size: number, t = 0): void {
  artIcons.drawHands(ctx, x, y, size, t);
}

/** A pizza slice, tip pointing in `angle` (0 = down) (art.drawPizzaSlice). */
export function drawPizzaSlice(ctx: Ctx, x: number, y: number, size: number, angle = 0): void {
  artIcons.drawPizzaSlice(ctx, x, y, size, angle + Math.PI / 2);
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

const PAD_COLORS: Record<string, string> = { A: '#4cc38a', B: '#ff5d6c', X: '#5aa9ff', Y: '#ffd34d' };

/**
 * A control glyph for the current device: a key cap (keyboard) or a round face button (gamepad). Touch has no
 * glyph (returns 0). Returns the width drawn.
 */
export function drawGlyph(ctx: Ctx, device: InputFrame['device'], key: string, pad: string, x: number, y: number, size: number): number {
  if (device === 'touch') return 0;
  if (device === 'gamepad') {
    ctx.save();
    ctx.beginPath();
    ctx.arc(x + size / 2, y, size / 2, 0, Math.PI * 2);
    ctx.fillStyle = '#1b1622';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = PAD_COLORS[pad] ?? '#fff';
    ctx.stroke();
    ctx.fillStyle = PAD_COLORS[pad] ?? '#fff';
    ctx.font = `700 ${Math.round(size * 0.56)}px Fredoka, system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pad, x + size / 2, y + 1);
    ctx.restore();
    return size;
  }
  ctx.save();
  ctx.font = `700 ${Math.round(size * 0.5)}px "JetBrains Mono", monospace`;
  const w = Math.max(size, ctx.measureText(key).width + size * 0.5);
  ctx.beginPath();
  ctx.roundRect?.(x, y - size / 2, w, size, size * 0.2);
  if (!ctx.roundRect) ctx.rect(x, y - size / 2, w, size);
  ctx.fillStyle = '#ece6f5';
  ctx.fill();
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.fillRect(x + 2, y + size / 2 - 4, w - 4, 3);
  ctx.fillStyle = '#1b1622';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(key, x + w / 2, y);
  ctx.restore();
  return w;
}
