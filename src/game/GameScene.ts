// STUB — replaced by the gameplay module (G3).
import type { InputFrame, Scene, SceneParams, Services } from '../contracts';
import { COLS, ROOM_X, ROOM_Y, TILE } from '../contracts';
import { art } from '../art';
import { LEVELS } from '../levels';
import { drawHud } from '../ui';

export function createGameScene(s: Services, p: SceneParams): Scene {
  const level = LEVELS[p.levelIndex ?? 0]!;
  const walls = level.map.map((r) => [...r].map((c) => c === '#'));
  const sock = { x: ROOM_X + 3 * TILE, y: ROOM_Y + 6 * TILE, t: 0 };
  s.bridge.state = () => ({ sock, level: level.id });
  return {
    enter() { s.audio.playMusic(level.music); },
    update(dt: number, input: InputFrame) {
      sock.t += dt;
      sock.x += input.move.x * 200 * dt;
      sock.y += input.move.y * 200 * dt;
      if (input.backPressed) s.goto('menu');
    },
    render(ctx) {
      art.drawFloor(ctx, level.theme, walls, sock.t);
      art.drawSock(ctx, { x: sock.x, y: sock.y, angle: 0, vx: 0, vy: 0, t: sock.t, dashing: false, hidden: false, scared: 0, caught: false, variant: 'hero' });
      drawHud(ctx, { levelIndex: 0, levelCount: LEVELS.length, levelName: s.t(`level.${level.id}`), take: 1, score: 0, time: sock.t, items: 0, itemsTotal: 0, dashCharge: 1, sniff: 0, massage: 0, difficulty: p.difficulty ?? 'normal' }, s);
      void COLS;
    },
  };
}
