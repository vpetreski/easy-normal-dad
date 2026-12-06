// STUB — replaced by the art module (G2). Placeholder shapes implementing the contract.
import type { ArtApi, Particles } from '../contracts';
import { ROOM_X, ROOM_Y, TILE } from '../contracts';

const particles = (): Particles => ({ emit() {}, update() {}, draw() {}, clear() {}, count: 0 });

export const art: ArtApi = {
  drawFloor(ctx, _theme, walls) {
    walls.forEach((row, y) => row.forEach((w, x) => {
      ctx.fillStyle = w ? '#3a3350' : (x + y) % 2 ? '#d9c9b0' : '#d2c1a6';
      ctx.fillRect(ROOM_X + x * TILE, ROOM_Y + y * TILE, TILE, TILE);
    }));
  },
  drawFurniture(ctx, f) {
    ctx.fillStyle = f.solid ? '#7a5a3a' : '#a0405080';
    ctx.fillRect(ROOM_X + f.x * TILE, ROOM_Y + f.y * TILE, f.w * TILE, f.h * TILE);
  },
  drawSock(ctx, p) {
    ctx.fillStyle = p.variant === 'hero' ? '#ff7fbf' : '#ff9fd0';
    ctx.beginPath(); ctx.arc(p.x, p.y, 14, 0, Math.PI * 2); ctx.fill();
  },
  drawMachine(ctx, p) {
    ctx.fillStyle = p.kind === 'washer' ? '#eef' : '#ccd';
    ctx.fillRect(p.x - 26, p.y - 26, 52, 52);
  },
  drawPickup(ctx, p) {
    ctx.fillStyle = '#ffd34d';
    ctx.beginPath(); ctx.arc(p.x, p.y, 8, 0, Math.PI * 2); ctx.fill();
  },
  drawLighting() {}, drawFilmLook() {}, drawClapperboard() {},
  createParticles: particles,
};
