// The HUD on the 40 px strip above the room, its two small overlays (massage pill, hint pill), the level intro
// card and the touch controls.
import type { HudState, Services, TouchView } from '../contracts';
import { ROOM_Y, VIEW_H, VIEW_W } from '../contracts';
import { clamp, easeOutBack, easeOutCubic } from '../engine/math';
import { C, DIFF_COLOR, dimInk, highContrast, reducedMotion, syncTheme } from './theme';
import { drawText, formatScore, formatTime, measureText } from './text';
import { roundRect } from './widgets';
import { drawClapIcon, drawHands, drawNose, drawSockIcon } from './icons';

const roll = { shown: 0, last: -1, pop: 0, prevScore: 0 };

/** The score as the HUD shows it, rolling toward `target` (exported for tests). */
export function rollScore(shown: number, target: number, dt: number): number {
  if (target < shown) return target;
  const diff = target - shown;
  const step = Math.max(60 * dt, diff * (1 - Math.pow(0.0005, dt)));
  return Math.min(target, shown + step);
}

export function drawHud(ctx: CanvasRenderingContext2D, hud: HudState, s: Services): void {
  syncTheme(s.settings);
  const now = s.now();
  const dt = roll.last < 0 ? 1 : clamp(now - roll.last, 0, 0.25);
  roll.last = now;
  if (hud.score > roll.prevScore) roll.pop = 1;
  roll.prevScore = hud.score;
  roll.shown = rollScore(roll.shown, hud.score, dt);
  roll.pop = Math.max(0, roll.pop - dt * 3);

  const H = ROOM_Y;
  const cy = H / 2;
  ctx.save();
  // strip
  const g = ctx.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, highContrast() ? '#000' : '#141019');
  g.addColorStop(1, highContrast() ? '#000' : '#0d0b12');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, VIEW_W, H);
  ctx.fillStyle = highContrast() ? '#fff' : 'rgba(255, 211, 77, 0.18)';
  ctx.fillRect(0, H - (highContrast() ? 2 : 1), VIEW_W, highContrast() ? 2 : 1);

  // left: SCENE n pill, room name, difficulty tag
  let x = 16;
  const sceneText = s.t('hud.scene', { n: hud.levelIndex + 1 });
  const sw = measureText(ctx, sceneText, { size: 16, weight: 700 }) + 18;
  roundRect(ctx, x, cy - 12, sw, 24, 6);
  ctx.fillStyle = C.yellow;
  ctx.fill();
  drawText(ctx, sceneText, x + sw / 2, cy + 1, { size: 16, weight: 700, color: C.outline, align: 'center', baseline: 'middle', outline: false });
  x += sw + 12;
  drawText(ctx, hud.levelName, x, cy + 1, { size: 20, weight: 600, baseline: 'middle', maxWidth: 270 });
  x += Math.min(270, measureText(ctx, hud.levelName, { size: 20, weight: 600 })) + 12;
  const dname = s.t(`menu.${hud.difficulty}`);
  const dw = measureText(ctx, dname, { size: 16, weight: 600 }) + 16;
  roundRect(ctx, x, cy - 11, dw, 22, 11);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = DIFF_COLOR[hud.difficulty];
  ctx.stroke();
  drawText(ctx, dname, x + dw / 2, cy + 1, { size: 16, weight: 600, color: DIFF_COLOR[hud.difficulty], align: 'center', baseline: 'middle' });
  x += dw + 22;

  // takes: four clapperboards, used ones crossed out
  drawText(ctx, s.t('hud.take'), x, cy + 1, { size: 16, weight: 700, color: dimInk(), baseline: 'middle' });
  x += measureText(ctx, s.t('hud.take'), { size: 16, weight: 700 }) + 20;
  for (let i = 1; i <= 4; i++) {
    const state = i < hud.take ? 'used' : i === hud.take ? 'current' : 'left';
    drawClapIcon(ctx, x, cy + 1, 24, state);
    x += 31;
  }

  // right group, laid out from the right edge (leave room for the touch pause button)
  let rx = VIEW_W - (s.touch.enabled ? 84 : 18);
  if (hud.bossHealth !== undefined) {
    const pips = 3, filled = Math.ceil(clamp(hud.bossHealth, 0, 1) * pips - 1e-6);
    for (let i = pips - 1; i >= 0; i--) {
      const px = rx - 10;
      ctx.beginPath();
      ctx.arc(px, cy, 8, 0, Math.PI * 2);
      ctx.fillStyle = i < filled ? C.red : 'rgba(255,255,255,0.12)';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = i < filled ? '#ffd0d5' : 'rgba(255,255,255,0.3)';
      ctx.stroke();
      rx -= 22;
    }
    drawText(ctx, s.t('hud.boss'), rx - 4, cy + 1, { size: 16, color: dimInk(), align: 'right', baseline: 'middle' });
    rx -= measureText(ctx, s.t('hud.boss'), { size: 16 }) + 22;
  }
  // sniff: a nose that glows and pulses faster as the pair gets closer
  const sn = clamp(hud.sniff, 0, 1);
  const pulse = reducedMotion() ? 0 : Math.max(0, Math.sin(now * (2 + sn * 10))) * sn * 0.35;
  drawNose(ctx, rx - 16, cy, 26 * (1 + pulse * 0.4), sn * (0.7 + pulse));
  const barW = 56;
  roundRect(ctx, rx - 40 - barW, cy - 4, barW, 8, 4);
  ctx.fillStyle = 'rgba(255,255,255,0.1)';
  ctx.fill();
  if (sn > 0.01) {
    roundRect(ctx, rx - 40 - barW, cy - 4, Math.max(8, barW * sn), 8, 4);
    ctx.fillStyle = sn > 0.66 ? '#ffb36b' : sn > 0.33 ? '#ffd38a' : '#a6b8d8';
    ctx.fill();
  }
  rx -= 40 + barW + 24;
  // dash charge ring
  const dc = clamp(hud.dashCharge, 0, 1);
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.beginPath();
  ctx.arc(rx - 12, cy, 11, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = dc >= 1 ? C.mint : C.blue;
  ctx.beginPath();
  ctx.arc(rx - 12, cy, 11, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * dc);
  ctx.stroke();
  if (dc >= 1) {
    ctx.fillStyle = C.mint;
    ctx.beginPath();
    ctx.moveTo(rx - 15, cy - 6);
    ctx.lineTo(rx - 7, cy);
    ctx.lineTo(rx - 15, cy + 6);
    ctx.closePath();
    ctx.fill();
  }
  rx -= 24 + 22;
  // time
  const timeText = formatTime(hud.time);
  drawText(ctx, timeText, rx, cy + 1, { size: 20, font: 'mono', weight: 400, align: 'right', baseline: 'middle', color: C.ink });
  rx -= measureText(ctx, timeText, { size: 20, font: 'mono', weight: 400 }) + 22;
  // score, rolling
  const scoreText = formatScore(roll.shown);
  ctx.save();
  const sc = 1 + (reducedMotion() ? 0 : easeOutCubic(roll.pop) * 0.18);
  const scoreW = measureText(ctx, scoreText, { size: 22, weight: 700 });
  ctx.translate(rx - scoreW / 2, cy + 1);
  ctx.scale(sc, sc);
  drawText(ctx, scoreText, 0, 0, { size: 22, weight: 700, color: C.yellow, align: 'center', baseline: 'middle' });
  ctx.restore();
  rx -= scoreW + 22;
  // items
  const itemsText = `${hud.items}/${hud.itemsTotal}`;
  drawText(ctx, itemsText, rx, cy + 1, { size: 20, weight: 600, align: 'right', baseline: 'middle', color: hud.items >= hud.itemsTotal && hud.itemsTotal > 0 ? C.mint : C.ink });
  rx -= measureText(ctx, itemsText, { size: 20, weight: 600 }) + 10;
  ctx.fillStyle = C.yellow;
  ctx.beginPath();
  ctx.arc(rx - 8, cy, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e0a92a';
  ctx.beginPath();
  ctx.arc(rx - 8, cy, 4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // overlay: the head massage
  if (hud.massage > 0) drawMassagePill(ctx, hud.massage, s, now);
  // overlay: the hint line, on the room's bottom wall
  if (hud.hint) drawHintPill(ctx, hud.hint);
}

function drawMassagePill(ctx: CanvasRenderingContext2D, secs: number, s: Services, now: number): void {
  const label = s.t('hud.noDeps');
  const timeText = `${secs.toFixed(1)}s`;
  const lw = measureText(ctx, label, { size: 18, weight: 600 });
  const tw = measureText(ctx, timeText, { size: 18, font: 'mono', weight: 700 });
  const w = 44 + tw + 14 + lw + 22, h = 34;
  const x = (VIEW_W - w) / 2, y = ROOM_Y + 7;
  ctx.save();
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = highContrast() ? '#000' : 'rgba(20, 40, 36, 0.88)';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = C.mint;
  ctx.stroke();
  drawHands(ctx, x + 24, y + h / 2 + 1, 26, reducedMotion() ? 0 : now);
  drawText(ctx, timeText, x + 44, y + h / 2 + 1, { size: 18, font: 'mono', weight: 700, baseline: 'middle', color: C.mint });
  drawText(ctx, label, x + 44 + tw + 14, y + h / 2 + 1, { size: 18, weight: 600, baseline: 'middle' });
  ctx.restore();
}

function drawHintPill(ctx: CanvasRenderingContext2D, hint: string): void {
  const w = Math.min(900, measureText(ctx, hint, { size: 18, weight: 600 }) + 36), h = 32;
  const x = (VIEW_W - w) / 2, y = VIEW_H - 8 - 40;
  ctx.save();
  roundRect(ctx, x, y, w, h, h / 2);
  ctx.fillStyle = highContrast() ? '#000' : 'rgba(11, 10, 16, 0.78)';
  ctx.fill();
  ctx.lineWidth = highContrast() ? 2 : 1;
  ctx.strokeStyle = highContrast() ? '#fff' : 'rgba(255,244,230,0.22)';
  ctx.stroke();
  drawText(ctx, hint, VIEW_W / 2, y + h / 2 + 1, { size: 18, weight: 600, align: 'center', baseline: 'middle', maxWidth: w - 24 });
  ctx.restore();
}

/**
 * The level intro card: the room's name and tagline across a dark band, progress 0..1 over its animation
 * (in, hold, out). `label` (optional, already translated) sits above the name, e.g. "SCENE 2 — TAKE 1".
 */
export function drawLevelIntro(ctx: CanvasRenderingContext2D, name: string, tagline: string, progress: number, label?: string): void {
  const p = clamp(progress, 0, 1);
  const a = p < 0.15 ? p / 0.15 : p > 0.82 ? (1 - p) / 0.18 : 1;
  const rm = reducedMotion();
  const slide = rm ? 0 : (1 - easeOutBack(Math.min(1, p / 0.18))) * 80 - (p > 0.82 ? easeOutCubic((p - 0.82) / 0.18) * 40 : 0);
  ctx.save();
  ctx.globalAlpha = a;
  const bandH = 190;
  const by = VIEW_H / 2 - bandH / 2;
  const g = ctx.createLinearGradient(0, by, 0, by + bandH);
  g.addColorStop(0, 'rgba(11,10,16,0)');
  g.addColorStop(0.2, 'rgba(11,10,16,0.85)');
  g.addColorStop(0.8, 'rgba(11,10,16,0.85)');
  g.addColorStop(1, 'rgba(11,10,16,0)');
  ctx.fillStyle = highContrast() ? 'rgba(0,0,0,0.92)' : g;
  ctx.fillRect(0, by, VIEW_W, bandH);
  if (label) {
    drawText(ctx, label, VIEW_W / 2 - slide * 0.5, by + 44, { size: 20, weight: 700, color: C.yellow, align: 'center', font: 'mono' });
  }
  drawText(ctx, name, VIEW_W / 2 + slide, by + 108, { size: 60, weight: 700, align: 'center', outline: C.outline, outlineWidth: 6, shadow: true });
  drawText(ctx, tagline, VIEW_W / 2 - slide, by + 150, { size: 26, weight: 500, align: 'center', color: dimInk(), shadow: true });
  ctx.restore();
}

/** The touch overlay: a floating stick, the dash button and the pause button (semi-transparent). */
export function drawTouchControls(ctx: CanvasRenderingContext2D, touch: TouchView): void {
  if (!touch.enabled) return;
  ctx.save();
  const hc = highContrast();
  // stick: where the thumb landed, and the knob
  if (touch.stick) {
    const { origin: o, knob: k } = touch.stick;
    ctx.fillStyle = hc ? 'rgba(0,0,0,0.5)' : 'rgba(255,255,255,0.08)';
    ctx.strokeStyle = hc ? '#fff' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = hc ? 3 : 2;
    ctx.beginPath();
    ctx.arc(o.x, o.y, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = hc ? 'rgba(255,255,255,0.9)' : 'rgba(255, 127, 191, 0.55)';
    ctx.beginPath();
    ctx.arc(k.x, k.y, 32, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = hc ? '#000' : 'rgba(255,255,255,0.6)';
    ctx.stroke();
  } else {
    // a ghost of the stick where thumbs usually go
    ctx.setLineDash([6, 8]);
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(170, VIEW_H - 150, 60, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  // dash
  const d = touch.dashCenter, r = touch.dashRadius * (touch.dashDown ? 0.93 : 1);
  ctx.fillStyle = touch.dashDown ? 'rgba(111, 227, 193, 0.5)' : hc ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.1)';
  ctx.strokeStyle = touch.dashDown ? C.mint : hc ? '#fff' : 'rgba(255,255,255,0.4)';
  ctx.lineWidth = hc ? 4 : 3;
  ctx.beginPath();
  ctx.arc(d.x, d.y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // a sock in a hurry: speed lines and a tilted sock
  ctx.strokeStyle = touch.dashDown ? '#fff' : 'rgba(255,255,255,0.7)';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (const [dy, len] of [[-16, 18], [-4, 26], [8, 18]] as const) {
    ctx.beginPath();
    ctx.moveTo(d.x - 40, d.y + dy - 6);
    ctx.lineTo(d.x - 40 + len, d.y + dy - 6);
    ctx.stroke();
  }
  ctx.globalAlpha = touch.dashDown ? 1 : 0.85;
  drawSockIcon(ctx, d.x + 10, d.y - 10, 50, { angle: 0.5, eyes: true });
  ctx.globalAlpha = 1;
  drawText(ctx, 'DASH', d.x, d.y + 36, { size: 18, weight: 700, align: 'center', baseline: 'middle', color: 'rgba(255,255,255,0.85)', outline: false });
  // pause
  const pc = touch.pauseCenter, pr = touch.pauseRadius;
  ctx.fillStyle = hc ? 'rgba(0,0,0,0.7)' : 'rgba(255,255,255,0.12)';
  ctx.strokeStyle = hc ? '#fff' : 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(pc.x, pc.y, pr * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#fff';
  ctx.fillRect(pc.x - 7, pc.y - 8, 5, 16);
  ctx.fillRect(pc.x + 2, pc.y - 8, 5, 16);
  ctx.restore();
}
