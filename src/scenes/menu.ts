// STUB — replaced by the UI module (G4).
import type { InputFrame, Scene, SceneParams, Services } from '../contracts';
import { drawText } from '../ui';

export function createMenuScene(s: Services, _p: SceneParams): Scene {
  return {
    update(_dt: number, input: InputFrame) {
      if (input.confirmPressed) s.goto('game', { difficulty: 'normal', levelIndex: 0 });
    },
    render(ctx) {
      drawText(ctx, 'menu', 640, 360, { align: 'center', size: 48 });
    },
  };
}
