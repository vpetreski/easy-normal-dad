import type { PickupPose } from '../contracts';
import { type Ctx, TAU, circle, drawGlow, ellipse, fillRR, glowSprite, heartPath, line, softShadow, sparklePath, tintedGlow } from './util';

/** A pizza slice, tip pointing along `angle` (0 = right); size ≈ length. */
export function drawPizzaSlice(c: Ctx, x: number, y: number, size: number, angle = Math.PI / 2): void {
  const k = size / 24;
  c.save();
  c.translate(x, y);
  c.rotate(angle - Math.PI / 2);
  c.scale(k, k);
  c.lineJoin = 'round';
  // cheese wedge
  c.beginPath();
  c.moveTo(0, 12);
  c.lineTo(-10, -8);
  c.quadraticCurveTo(0, -12.5, 10, -8);
  c.closePath();
  const g = c.createLinearGradient(-10, -10, 10, 12);
  g.addColorStop(0, '#ffe07a');
  g.addColorStop(1, '#f4b23c');
  c.fillStyle = g;
  c.fill();
  c.lineWidth = 2;
  c.strokeStyle = '#9a5a12';
  c.stroke();
  // crust
  c.beginPath();
  c.moveTo(-11, -8);
  c.quadraticCurveTo(0, -14.5, 11, -8);
  c.lineWidth = 5;
  c.strokeStyle = '#9a5a12';
  c.stroke();
  c.lineWidth = 3;
  c.strokeStyle = '#e09a4a';
  c.stroke();
  for (const [px, py, r] of [[-4, -4, 2.6], [3.5, -5, 2.3], [0, 3, 2.2]] as const) {
    circle(c, px, py, r, '#d6392f', '#7a1610', 1.1);
    circle(c, px - r * 0.3, py - r * 0.3, r * 0.3, 'rgba(255,255,255,0.45)');
  }
  // a cheese drip
  c.beginPath();
  c.moveTo(-5.5, 1);
  c.quadraticCurveTo(-5, 5, -3.6, 4.8);
  c.lineWidth = 1.6;
  c.strokeStyle = '#f4b23c';
  c.stroke();
  c.restore();
}

function handShape(c: Ctx, mode: 'stroke' | 'fill'): void {
  const shapes: [number, number, number, number, number][] = [
    [-5.6, -12, 2.9, 10, 1.45],
    [-2.4, -13.5, 2.9, 11.5, 1.45],
    [0.8, -13, 2.9, 11, 1.45],
    [4, -11, 2.8, 9, 1.4],
  ];
  c.beginPath();
  for (const [x, y, w, h, r] of shapes) {
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }
  c.moveTo(-6, -4);
  c.arcTo(7, -4, 7, 7, 4);
  c.arcTo(7, 7, -6, 7, 4.5);
  c.arcTo(-6, 7, -6, -4, 4.5);
  c.arcTo(-6, -4, 7, -4, 4);
  c.closePath();
  c.save();
  c.translate(-6, 2);
  c.rotate(-0.75);
  c.moveTo(-1.5, -8);
  c.arcTo(1.5, -8, 1.5, 1, 1.5);
  c.arcTo(1.5, 1, -1.5, 1, 1.5);
  c.arcTo(-1.5, 1, -1.5, -8, 1.5);
  c.arcTo(-1.5, -8, 1.5, -8, 1.5);
  c.closePath();
  c.restore();
  if (mode === 'stroke') {
    c.lineWidth = 3.2;
    c.strokeStyle = '#a8653e';
    c.stroke();
  } else {
    const g = c.createLinearGradient(-6, -13, 7, 7);
    g.addColorStop(0, '#ffe2c8');
    g.addColorStop(1, '#f5b78e');
    c.fillStyle = g;
    c.fill();
  }
}

function oneHand(c: Ctx): void {
  handShape(c, 'stroke');
  handShape(c, 'fill');
  c.beginPath();
  c.arc(0.5, 2.5, 3, Math.PI * 0.15, Math.PI * 0.85);
  c.lineWidth = 0.9;
  c.strokeStyle = 'rgba(168,101,62,0.5)';
  c.stroke();
}

/** Two little cartoon hands (the head massage); size ≈ overall width. */
export function drawHands(c: Ctx, x: number, y: number, size: number, t = 0): void {
  const k = size / 34;
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.lineJoin = 'round';
  const wig = Math.sin(t * 6) * 0.08;
  c.save();
  c.translate(-8, 2);
  c.rotate(-0.3 + wig);
  c.scale(-1, 1);
  oneHand(c);
  c.restore();
  c.save();
  c.translate(8, 2);
  c.rotate(0.3 - wig);
  oneHand(c);
  c.restore();
  c.restore();
}

function sparkle(c: Ctx, x: number, y: number, r: number, col = '#ffffff'): void {
  c.beginPath();
  sparklePath(c, x, y, r);
  c.fillStyle = col;
  c.fill();
}

/** A collectible: bobs, glints; in the dark only a faint twinkle. */
export function drawPickup(c: Ctx, p: PickupPose): void {
  const t = p.t;
  const seed = (p.x * 0.031 + p.y * 0.017) % TAU;
  if (!p.lit) {
    const a = 0.18 + Math.max(0, Math.sin(t * 2.3 + seed)) * 0.4;
    c.globalAlpha = a;
    sparkle(c, p.x, p.y - 3, 3 + a * 3, '#fff6d8');
    c.globalAlpha = 1;
    return;
  }
  const bob = Math.sin(t * 3 + seed) * 3;
  softShadow(c, p.x, p.y + 9, 9 - bob * 0.6, 3.2, 0.32);
  c.save();
  c.translate(p.x, p.y - 4 + bob);
  c.scale(1.15, 1.15);
  c.lineJoin = 'round';
  c.lineCap = 'round';
  switch (p.kind) {
    case 'coin': {
      const sx = Math.cos(t * 3 + seed);
      const w = Math.max(0.14, Math.abs(sx));
      if (w < 0.98) ellipse(c, 0.8 * Math.sign(sx || 1), 0, 8 * w + 1.4, 8, '#b07a12', '#7a4e06', 1.6);
      const g = c.createLinearGradient(-6, -8, 6, 8);
      g.addColorStop(0, '#fff1a6');
      g.addColorStop(0.5, '#ffd23f');
      g.addColorStop(1, '#e09a14');
      ellipse(c, 0, 0, 8 * w, 8, g, '#8a5a06', 1.8);
      if (w > 0.4) {
        ellipse(c, 0, 0, 5.6 * w, 5.6, undefined, 'rgba(160,100,10,0.7)', 1.2);
        c.save();
        c.scale(w, 1);
        c.beginPath();
        heartPath(c, 0, 0.2, 6);
        c.fillStyle = '#e8a91c';
        c.fill();
        c.restore();
      }
      break;
    }
    case 'button': {
      const g = c.createRadialGradient(-2, -2, 1, 0, 0, 9);
      g.addColorStop(0, '#ffa6bf');
      g.addColorStop(1, '#e8457a');
      circle(c, 0, 0, 8.5, g, '#8a1f45', 2);
      circle(c, 0, 0, 6, undefined, 'rgba(140,30,70,0.45)', 1.2);
      for (const [hx, hy] of [[-2, -2], [2, -2], [-2, 2], [2, 2]] as const) circle(c, hx, hy, 1.15, '#6a1234');
      line(c, -2, -2, 2, 2, '#fff1f6', 1);
      line(c, 2, -2, -2, 2, '#fff1f6', 1);
      break;
    }
    case 'brick': {
      fillRR(c, -10, -6, 20, 14, 2.5, '#c8322a', '#6a120e', 2);
      fillRR(c, -10, -6, 20, 8, 2.5, '#ef4a3e');
      line(c, -9, 2, 9, 2, 'rgba(90,10,8,0.5)', 1);
      for (const sx of [-5, 5]) for (const sy of [-3.5, 0.5]) {
        ellipse(c, sx, sy - 1, 3, 2.2, '#c8322a');
        ellipse(c, sx, sy - 2, 3, 2.2, '#ff6b5e', '#6a120e', 1.1);
        ellipse(c, sx - 0.8, sy - 2.6, 1.1, 0.7, 'rgba(255,255,255,0.7)');
      }
      c.beginPath();
      c.moveTo(-10, -6);
      c.lineTo(10, -6);
      c.lineTo(10, 8);
      c.lineTo(-10, 8);
      c.closePath();
      c.lineWidth = 2;
      c.strokeStyle = '#6a120e';
      c.stroke();
      break;
    }
    case 'pick': {
      c.rotate(Math.sin(t * 2 + seed) * 0.25);
      c.beginPath();
      c.moveTo(0, 10);
      c.bezierCurveTo(-4, 6, -10, -2, -9, -6);
      c.bezierCurveTo(-8, -10, 8, -10, 9, -6);
      c.bezierCurveTo(10, -2, 4, 6, 0, 10);
      c.closePath();
      const g = c.createLinearGradient(-8, -9, 8, 9);
      g.addColorStop(0, '#c3a2ff');
      g.addColorStop(1, '#6f3fe0');
      c.fillStyle = g;
      c.fill();
      c.lineWidth = 2;
      c.strokeStyle = '#3a1a8a';
      c.stroke();
      ellipse(c, -3.5, -5, 3.2, 1.6, 'rgba(255,255,255,0.55)', undefined, 0, -0.3);
      sparkle(c, 1, 0, 3, '#fff3b0');
      break;
    }
    case 'massage': {
      c.globalCompositeOperation = 'lighter';
      drawGlow(c, tintedGlow('#ffd2f0'), 0, 0, 20, 0.45);
      c.globalCompositeOperation = 'source-over';
      drawHands(c, 0, 0, 26, t);
      for (let i = 0; i < 3; i++) {
        const a = t * 2 + (i * TAU) / 3;
        const s = 2 + Math.max(0, Math.sin(t * 5 + i * 2)) * 2.5;
        sparkle(c, Math.cos(a) * 15, Math.sin(a) * 10 - 2, s, i % 2 ? '#fff6b0' : '#ffffff');
      }
      break;
    }
    case 'pizza':
      drawPizzaSlice(c, 0, 0, 22, Math.PI / 2 + Math.sin(t * 2 + seed) * 0.2);
      break;
    case 'pair': {
      c.globalCompositeOperation = 'lighter';
      drawGlow(c, tintedGlow('#ff7ab8'), 0, 0, 26 + Math.sin(t * 3) * 3, 0.55);
      c.globalCompositeOperation = 'source-over';
      c.save();
      c.rotate(t * 0.8);
      sparkle(c, 0, 0, 11 + Math.sin(t * 4) * 2, '#ffffff');
      c.rotate(Math.PI / 4);
      c.globalAlpha = 0.7;
      sparkle(c, 0, 0, 6.5, '#ffd1e6');
      c.restore();
      c.globalAlpha = 1;
      c.beginPath();
      heartPath(c, 0, 0.5, 6);
      c.fillStyle = '#ff5fa2';
      c.fill();
      break;
    }
  }
  c.restore();
  // the glint: a quick star at the top-right every couple of seconds
  const ph = (t * 0.55 + seed * 0.3) % 1;
  if (ph < 0.22) {
    const s = Math.sin((ph / 0.22) * Math.PI);
    c.globalCompositeOperation = 'lighter';
    drawGlow(c, glowSprite(), p.x + 6, p.y - 11 + bob, 7 * s, 0.6);
    c.globalCompositeOperation = 'source-over';
    sparkle(c, p.x + 6, p.y - 11 + bob, 5 * s + 0.01);
  }
}
