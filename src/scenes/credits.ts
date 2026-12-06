// Credits: a slow scroll over warm music, roles as in the article, a few true jokes, "Made with Claude Code" and
// the GitHub link. Any key or tap → menu.
import type { InputFrame, Scene, SceneParams, Services } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';
import {
  Outro, UI_COLORS as C, drawBackdrop, drawFade, drawHeart, drawMachineIcon, drawPizzaSlice, drawSockIcon, drawText,
  syncTheme,
} from '../ui';
import { dimInk, faintInk, reducedMotion } from '../ui/theme';
import { initialDevice, trackDevice, type Device } from './common';
import { langShortcut } from '../ui/uiinput';

type Entry =
  | { kind: 'title'; text: string }
  | { kind: 'sub'; text: string }
  | { kind: 'role'; role: string; name: string }
  | { kind: 'line'; text: string }
  | { kind: 'big'; text: string; color?: string }
  | { kind: 'link'; text: string }
  | { kind: 'gap'; h: number };

const HEIGHTS: Record<Entry['kind'], number> = { title: 96, sub: 60, role: 104, line: 54, big: 74, link: 48, gap: 0 };
const SPEED = 54;

export function createCreditsScene(s: Services, _p: SceneParams): Scene {
  const t = (k: string) => s.t(k);
  let time = 0;
  let device: Device = s.touch.enabled ? 'touch' : initialDevice();
  const out = new Outro(0.5);
  const dadLine = () => {
    const n = s.progress.dadWins;
    return n <= 0 ? t('credits.dad') : n === 1 ? t('credits.dad.won') : s.t('credits.dad.wonMany', { n });
  };
  const entries = (): Entry[] => [
    { kind: 'title', text: t('credits.title') },
    { kind: 'sub', text: t('credits.tagline') },
    { kind: 'gap', h: 60 },
    { kind: 'role', role: t('credits.director'), name: t('credits.directorName') },
    { kind: 'role', role: t('credits.screaming'), name: t('credits.screamingName') },
    { kind: 'role', role: t('credits.design'), name: t('credits.designName') },
    { kind: 'role', role: t('credits.permission'), name: t('credits.permissionName') },
    { kind: 'role', role: t('credits.else'), name: t('credits.elseName') },
    { kind: 'gap', h: 70 },
    { kind: 'line', text: t('credits.machine') },
    { kind: 'line', text: t('credits.takes') },
    { kind: 'line', text: t('credits.socks') },
    { kind: 'line', text: t('credits.pizza') },
    { kind: 'line', text: dadLine() },
    { kind: 'gap', h: 90 },
    { kind: 'big', text: t('credits.madeWith'), color: C.orange },
    { kind: 'sub', text: t('credits.github') },
    { kind: 'link', text: t('credits.url') },
    { kind: 'gap', h: 60 },
    { kind: 'big', text: t('credits.thanks'), color: C.pink },
  ];
  const heightOf = (e: Entry) => (e.kind === 'gap' ? e.h : HEIGHTS[e.kind]);
  const total = () => entries().reduce((a, e) => a + heightOf(e), 0);
  // the scroll stops when the last block sits a little above the middle
  const maxScroll = () => VIEW_H + total() - VIEW_H / 2 - 120;
  s.bridge.state = () => ({ scroll: Math.min(maxScroll(), time * SPEED) });

  return {
    enter() {
      s.audio.playMusic('credits', 2);
    },
    update(dt: number, input: InputFrame) {
      time += dt;
      device = trackDevice(device, input);
      if (langShortcut(s)) input = { ...input, anyPressed: false };
      if (out.running) {
        if (out.update(dt)) s.goto('menu');
        return;
      }
      if (time > 0.8 && input.anyPressed) {
        s.audio.sfx('uiBack');
        out.start();
      }
    },
    render(ctx) {
      syncTheme(s.settings);
      drawBackdrop(ctx, time, { lampX: 1040, lampY: 110, warmth: 0.85 });
      const scroll = Math.min(maxScroll(), time * (reducedMotion() ? SPEED * 0.8 : SPEED));
      let y = VIEW_H - scroll;
      const cx = VIEW_W / 2;
      for (const e of entries()) {
        const h = heightOf(e);
        if (y > -120 && y < VIEW_H + 40) {
          // fade near the top and bottom edges
          const a = Math.max(0, Math.min(1, (y + 40) / 140, (VIEW_H - 40 - y) / 140));
          ctx.save();
          ctx.globalAlpha = a;
          switch (e.kind) {
            case 'title':
              drawText(ctx, e.text, cx, y + 64, { size: 68, weight: 700, align: 'center', outline: '#1a1124', outlineWidth: 7, shadow: true });
              break;
            case 'sub':
              drawText(ctx, e.text, cx, y + 36, { size: 24, weight: 500, align: 'center', color: dimInk(), shadow: true });
              break;
            case 'role':
              drawText(ctx, e.role, cx, y + 32, { size: 22, weight: 500, align: 'center', color: dimInk(), shadow: true });
              drawText(ctx, e.name, cx, y + 74, { size: 38, weight: 700, align: 'center', color: C.ink, shadow: true });
              break;
            case 'line':
              drawText(ctx, e.text, cx, y + 34, { size: 24, weight: 500, align: 'center', color: C.ink, shadow: true });
              break;
            case 'big':
              drawText(ctx, e.text, cx, y + 52, { size: 46, weight: 700, align: 'center', color: e.color ?? C.ink, outline: '#1a1124', outlineWidth: 5, shadow: true });
              break;
            case 'link':
              drawText(ctx, e.text, cx, y + 32, { size: 24, weight: 700, align: 'center', color: C.blue, font: 'mono', shadow: true });
              break;
            case 'gap':
              break;
          }
          ctx.restore();
        }
        y += h;
      }
      // the cast, resting at the bottom of the frame
      const rm = reducedMotion();
      const sway = rm ? 0 : Math.sin(time * 1.6) * 3;
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      ctx.beginPath();
      ctx.ellipse(170, 690, 90, 12, 0, 0, Math.PI * 2);
      ctx.ellipse(1110, 692, 70, 10, 0, 0, Math.PI * 2);
      ctx.fill();
      drawSockIcon(ctx, 140, 640 + sway, 90, { angle: 0.08, blink: Math.floor(time * 4) % 23 === 0 });
      drawSockIcon(ctx, 200, 640 - sway, 90, { twin: true, angle: -0.08, blink: Math.floor(time * 4) % 29 === 0 });
      drawHeart(ctx, 172, 572 + sway, 22 + (rm ? 0 : Math.sin(time * 4) * 2));
      drawMachineIcon(ctx, 1110, 640, 96, 'asleep', time);
      for (let i = 0; i < 3; i++) {
        const k = rm ? i / 3 : ((time * 0.4 + i / 3) % 1);
        drawText(ctx, 'z', 1150 + k * 30, 590 - k * 60, { size: 16 + k * 10, weight: 700, color: dimInk(), alpha: 1 - k });
      }
      // a pizza slice that is, for the record, not in the game
      drawPizzaSlice(ctx, 1210, 676, 34, 0.9);
      drawText(ctx, s.t(device === 'touch' ? 'ui.tapAnywhere' : device === 'gamepad' ? 'ui.anyButton' : 'ui.anyKey'), VIEW_W - 24, 36, { size: 22, align: 'right', color: faintInk(), alpha: time > 2 ? 0.9 : 0 });
      drawFade(ctx, out.progress);
      drawFade(ctx, 1 - Math.min(1, time / 0.6));
    },
  };
}
