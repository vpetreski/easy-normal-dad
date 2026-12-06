// STUB — replaced by the UI module (G4).
import type { InputFrame, Scene, SceneParams, Services } from '../contracts';
import { drawText } from '../ui';

export function createBootScene(s: Services, _p: SceneParams): Scene {
  return {
    update(_dt: number, _input: InputFrame) {
      s.goto('title');
    },
    render(ctx) {
      drawText(ctx, 'boot', 640, 360, { align: 'center', size: 48 });
    },
  };
}
