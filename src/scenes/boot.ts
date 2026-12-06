// Boot: "loading the laundry…", then a press-to-start card that unlocks audio (iOS needs a gesture), with a
// rotating loading tip. → title.
import type { InputFrame, Scene, SceneParams, Services } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';
import { easeOutBack } from '../engine/math';
import {
  TIP_COUNT, UI_COLORS as C, drawBackdrop, drawFade, drawMachineIcon, drawPanel, drawParagraph, drawSockIcon, drawText,
  Outro, paragraphHeight, roundRect, syncTheme,
} from '../ui';
import { highContrast, reducedMotion } from '../ui/theme';
import { drawLangPill, hitRect, inRect } from '../ui/widgets';
import { langShortcut, toggleLang } from '../ui/uiinput';
import { initialDevice, trackDevice, type Device } from './common';

const LOAD = 0.8;
const TIP_EVERY = 4.5;
const PILL = { x: VIEW_W - 196, y: 26, w: 160, h: 64 };

export function createBootScene(s: Services, _p: SceneParams): Scene {
  let t = 0;
  let started = false;
  let device: Device = initialDevice();
  let tip = Math.floor(Math.random() * TIP_COUNT);
  let tipT = 0;
  const out = new Outro(0.45);
  s.bridge.state = () => ({ ready: t >= LOAD, started, targets: [{ id: 'lang', ...hitRect(PILL) }] });

  return {
    update(dt: number, input: InputFrame) {
      t += dt;
      tipT += dt;
      device = trackDevice(device, input);
      if (langShortcut(s)) input = { ...input, anyPressed: false };
      if (input.tap && inRect(input.tap, hitRect(PILL))) {
        toggleLang(s);
        input = { ...input, tap: null, anyPressed: false };
      }
      if (tipT >= TIP_EVERY) {
        tipT = 0;
        tip = (tip + 1) % TIP_COUNT;
      }
      if (!started && t > 0.3 && input.anyPressed) {
        started = true;
        // the app's input handlers unlock audio inside the gesture itself (iOS needs that; this frame-loop code is
        // not a gesture). playMusic waits for the unlock, so the title theme starts as soon as sound can play.
        if (s.audio.unlocked) s.audio.sfx('uiSelect');
        else void s.audio.unlock().then(() => s.audio.sfx('uiSelect'));
        s.audio.playMusic('title', 1.2);
        out.start();
      }
      if (out.update(dt)) s.goto('title');
    },
    render(ctx) {
      syncTheme(s.settings);
      drawBackdrop(ctx, t, { lampX: 640, lampY: 120 });
      const k = reducedMotion() ? 1 : easeOutBack(Math.min(1, t / 0.5));
      // the card
      const card = { x: 230, y: 140, w: 820, h: 340 };
      ctx.save();
      ctx.translate(VIEW_W / 2, card.y + card.h / 2);
      ctx.scale(0.92 + 0.08 * k, 0.92 + 0.08 * k);
      ctx.translate(-VIEW_W / 2, -(card.y + card.h / 2));
      drawPanel(ctx, card, { radius: 28 });
      const bob = reducedMotion() ? 0 : Math.sin(t * 2.4) * 4;
      drawSockIcon(ctx, card.x + 92, card.y + 118 + bob, 120, { angle: -0.12, blink: Math.floor(t * 10) % 37 === 0 });
      drawMachineIcon(ctx, card.x + card.w - 92, card.y + 120, 110, 'calm', t, Math.PI * 0.95);
      drawText(ctx, 'Easy, Normal, Dad', VIEW_W / 2, card.y + 100, {
        size: 54, weight: 700, align: 'center', outline: C.outline, outlineWidth: 6, shadow: true,
      });
      drawText(ctx, s.t('boot.sub'), VIEW_W / 2, card.y + 140, { size: 22, align: 'center', color: C.dim });
      const ready = t >= LOAD;
      if (!ready) {
        const bw = 360, bx = (VIEW_W - bw) / 2, by = card.y + 220;
        roundRect(ctx, bx, by, bw, 14, 7);
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        ctx.fill();
        roundRect(ctx, bx, by, Math.max(14, bw * Math.min(1, t / LOAD)), 14, 7);
        ctx.fillStyle = C.pink;
        ctx.fill();
        drawText(ctx, s.t('boot.loading'), VIEW_W / 2, by + 52, { size: 22, font: 'mono', align: 'center', color: C.dim });
      } else {
        const label = device === 'touch' ? s.t('boot.tap') : device === 'gamepad' ? s.t('boot.pad') : s.t('boot.press');
        const pulse = reducedMotion() ? 1 : 1 + Math.sin(t * 4) * 0.035;
        ctx.save();
        ctx.translate(VIEW_W / 2, card.y + 250);
        ctx.scale(pulse, pulse);
        ctx.font = '700 34px Fredoka, system-ui, sans-serif';
        const w = ctx.measureText(label).width + 96;
        ctx.fillStyle = 'rgba(0,0,0,0.4)';
        roundRect(ctx, -w / 2, -42 + 6, w, 84, 42);
        ctx.fill();
        roundRect(ctx, -w / 2, -42, w, 84, 42);
        ctx.fillStyle = C.pink;
        ctx.fill();
        if (highContrast()) {
          ctx.lineWidth = 3;
          ctx.strokeStyle = '#fff';
          ctx.stroke();
        }
        drawText(ctx, label, 0, 2, { size: 34, weight: 700, align: 'center', baseline: 'middle', color: C.outline });
        ctx.restore();
      }
      ctx.restore();
      // the tip
      const tipText = s.t(`tip.${tip + 1}`);
      const tw = 900;
      const th = paragraphHeight(ctx, tipText, tw - 130, { size: 24 }) + 36;
      const tipA = reducedMotion() ? 1 : Math.min(1, tipT / 0.35, (TIP_EVERY - tipT) / 0.35);
      ctx.save();
      ctx.globalAlpha = Math.max(0, tipA);
      const tr = { x: (VIEW_W - tw) / 2, y: 540, w: tw, h: th };
      drawPanel(ctx, tr, { radius: 18, shadow: false });
      drawText(ctx, s.t('boot.tip'), tr.x + 26, tr.y + 18 + 25, { size: 24, weight: 700, color: C.yellow });
      drawParagraph(ctx, tipText, tr.x + 100, tr.y + 18 - 1, tw - 130, { size: 24, weight: 500 });
      ctx.restore();
      drawLangPill(ctx, PILL, s.settings.lang, { focused: false, t });
      drawFade(ctx, out.progress);
      drawFade(ctx, 1 - Math.min(1, t / 0.3));
      void VIEW_H;
    },
  };
}
