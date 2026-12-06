import { mix } from './color';
import { type Ctx, clamp, drawGlow, ellipse, tintedGlow } from './util';

/** The sniff-meter nose; glow 0..1 (cold blue when far, warm pink-gold when close). size ≈ width. */
export function drawNose(c: Ctx, x: number, y: number, size: number, glow: number): void {
  const g = clamp(glow, 0, 1);
  const k = size / 40;
  const col = mix('#8ec5ff', g > 0.5 ? '#ffb347' : '#ff6fae', g > 0.5 ? (g - 0.5) * 2 : g * 2);
  c.save();
  c.translate(x, y);
  c.scale(k, k);
  c.globalCompositeOperation = 'lighter';
  drawGlow(c, tintedGlow(col), 0, 2, 26 + g * 16, 0.25 + g * 0.6);
  c.globalCompositeOperation = 'source-over';
  c.lineJoin = 'round';
  c.lineCap = 'round';
  // sniff lines, more when closer
  const lines = Math.round(g * 3);
  for (let i = 0; i < lines; i++) {
    const a = -Math.PI / 2 + (i - (lines - 1) / 2) * 0.55;
    c.beginPath();
    c.moveTo(Math.cos(a) * 20, Math.sin(a) * 20 - 2);
    c.quadraticCurveTo(Math.cos(a) * 24 + 3, Math.sin(a) * 24 - 2, Math.cos(a) * 28, Math.sin(a) * 28 - 2);
    c.lineWidth = 2.4;
    c.strokeStyle = col;
    c.stroke();
  }
  // bridge, wings and the round tip
  const skin = '#ffc6a8', ol = '#9a5a3c';
  c.beginPath();
  c.moveTo(-5, -15);
  c.quadraticCurveTo(-6, -2, -10, 4);
  c.quadraticCurveTo(-15, 7, -13, 11);
  c.quadraticCurveTo(-10, 15, -4, 13);
  c.quadraticCurveTo(0, 16, 4, 13);
  c.quadraticCurveTo(10, 15, 13, 11);
  c.quadraticCurveTo(15, 7, 10, 4);
  c.quadraticCurveTo(6, -2, 5, -15);
  c.closePath();
  const sg = c.createLinearGradient(-12, -15, 12, 15);
  sg.addColorStop(0, '#ffe0cf');
  sg.addColorStop(1, skin);
  c.fillStyle = sg;
  c.fill();
  c.lineWidth = 2.4;
  c.strokeStyle = ol;
  c.stroke();
  ellipse(c, 0, 6, 7.5, 6.5, '#ffd2b8', ol, 1.8);
  ellipse(c, -2.2, 3.5, 2.4, 1.6, 'rgba(255,255,255,0.75)');
  ellipse(c, -5.5, 11.5, 2.3, 1.4, '#7a3a26');
  ellipse(c, 5.5, 11.5, 2.3, 1.4, '#7a3a26');
  if (g > 0.05) ellipse(c, 0, 7, 7.5, 6.5, `rgba(255,120,160,${(g * 0.25).toFixed(3)})`);
  c.restore();
}
