// STUB — replaced by the UI module (G4).
import type { InputFrame, Scene, SceneParams, Services } from '../contracts';
import { drawText } from '../ui';

export function createWinScene(s: Services, _p: SceneParams): Scene {
  return {
    update(_dt: number, input: InputFrame) {
      if (input.confirmPressed) s.goto('credits');
    },
    render(ctx) {
      drawText(ctx, 'win', 640, 360, { align: 'center', size: 48 });
    },
  };
}
