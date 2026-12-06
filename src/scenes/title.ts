// Title = plan mode. A terminal types the brief, Claude thinks and shows a plan ("One HTML file" struck through:
// "Okay, maybe a few files"), the brother adds the scream, then "Approve plan? (y/n)". y → menu; n → "Too late.
// The kids already pressed yes." → menu. After the first full view, any key skips (localStorage end.seenIntro).
// The bottom bar holds the plan-mode indicator, the skip hint or the Yes/No buttons, and the EN | ES pill.
import type { InputFrame, Rect, Scene, SceneParams, Services } from '../contracts';
import {
  FocusNav, Outro, Terminal, UI_COLORS as C, drawBackdrop, drawButton, drawFade, drawIris, drawText, syncTheme,
} from '../ui';
import { dimInk } from '../ui/theme';
import { drawGlyph } from '../ui/icons';
import { drawLangPill, hitRect, inRect } from '../ui/widgets';
import { langShortcut, toggleLang } from '../ui/uiinput';
import { hasSeenIntro, initialDevice, markIntroSeen, trackDevice, type Device } from './common';

type Phase = 'intro' | 'approve' | 'answered';

const WIN: Rect = { x: 50, y: 12, w: 1180, h: 606 };
const BAR_Y = 628;
const PILL: Rect = { x: 1070, y: BAR_Y + 10, w: 160, h: 64 };

export function createTitleScene(s: Services, _p: SceneParams): Scene {
  const t = (k: string, v?: Record<string, string | number>) => s.t(k, v);
  const term = new Terminal(s);
  const seen = hasSeenIntro();
  let phase: Phase = 'intro';
  let time = 0;
  let device: Device = s.touch.enabled ? 'touch' : initialDevice();
  let answer: 'y' | 'n' | null = null;
  const out = new Outro(0.6);
  let skipping = false;
  const nav = new FocusNav(s);
  const chips: Record<'yes' | 'no', Rect> = {
    yes: { x: 440, y: BAR_Y, w: 190, h: 84 },
    no: { x: 650, y: BAR_Y, w: 190, h: 84 },
  };

  // built once, from functions: a language switch (L or the pill) re-renders every line in the new language
  term
    .wait(0.7)
    .type(() => t('title.brief'))
    .think(2.1, [() => t('title.thinking'), () => t('title.pairing')], () => t('title.thought', { n: 2 }), false)
    .say(() => t('title.reply'))
    .wait(0.2)
    .box(() => t('title.planTitle'))
    .item(() => t('title.plan1'), false, 0.7)
    .strike(0, () => t('title.plan1b'))
    .item(() => t('title.plan2'))
    .item(() => t('title.plan3'))
    .item(() => t('title.plan4'), false, 0.9)
    .type(() => t('title.son'), () => t('title.sonCaption'))
    .think(1.2, [() => t('title.updating')], () => t('title.thought', { n: 1 }), false)
    .item(() => t('title.plan5'), true, 0.3)
    .say(() => t('title.reply2'))
    .wait(0.3)
    .ask(() => t('title.approve'))
    .call(() => {
      phase = 'approve';
      markIntroSeen();
      nav.set([
        { id: 'yes', rect: chips.yes, kind: 'button' },
        { id: 'no', rect: chips.no, kind: 'button' },
      ], 'yes');
    });

  s.bridge.state = () => ({
    phase, answer, seen,
    targets: [{ id: 'lang', ...hitRect(PILL) }, ...(phase === 'approve' ? nav.items.map((x) => ({ id: x.id, ...hitRect(x.rect) })) : [])],
  });

  const choose = (a: 'y' | 'n') => {
    if (phase !== 'approve') return;
    phase = 'answered';
    answer = a;
    term.answer(a);
    if (a === 'y') {
      s.audio.sfx('promptYes');
      term.wait(0.25).say(() => t('title.approved'), C.green).wait(0.5).call(() => out.start());
    } else {
      s.audio.sfx('promptNo');
      term.wait(0.35).say(() => t('title.tooLate'), C.yellow).wait(1.5).call(() => out.start());
    }
  };

  const skip = () => {
    if (skipping) return;
    skipping = true;
    out.duration = 0.35;
    out.start();
  };

  return {
    enter() {
      s.audio.playMusic('title', 1.2);
    },
    update(dt: number, input: InputFrame) {
      time += dt;
      device = trackDevice(device, input);
      if (langShortcut(s)) input = { ...input, anyPressed: false };
      term.update(dt);
      if (input.tap && inRect(input.tap, hitRect(PILL))) {
        toggleLang(s);
        input = { ...input, tap: null, anyPressed: false };
      }
      if (phase === 'approve') {
        if (input.noPressed) choose('n');
        else if (input.yesPressed && !input.confirmPressed) choose('y');
        else {
          const ev = nav.update(dt, input);
          if (ev?.type === 'activate') choose(ev.id === 'yes' ? 'y' : 'n');
          else if (ev?.type === 'back') choose('n');
          else if (seen && input.anyPressed && !input.tap && !input.leftPressed && !input.rightPressed && !input.confirmPressed) skip();
        }
      } else if (phase === 'intro' && seen && time > 0.3 && input.anyPressed) skip();
      if (out.update(dt)) s.goto('menu');
    },
    render(ctx) {
      syncTheme(s.settings);
      drawBackdrop(ctx, time, { lampX: 160, lampY: 80, warmth: 0.7 });
      term.render(ctx, WIN, { title: t('title.window'), fontSize: 22, cursor: true });
      drawText(ctx, `✻ ${t('title.welcome')}`, WIN.x + WIN.w - 24, WIN.y + 19, {
        font: 'mono', size: 16, weight: 700, color: C.orange, align: 'right', baseline: 'middle',
      });
      // bottom bar: plan mode on · skip hint or Yes/No · EN | ES
      const cy = BAR_Y + 42;
      ctx.fillStyle = C.mint;
      ctx.fillRect(WIN.x + 6, cy - 12, 5, 22);
      ctx.fillRect(WIN.x + 16, cy - 12, 5, 22);
      drawText(ctx, t('title.planMode'), WIN.x + 34, cy + 1, { font: 'mono', size: 22, weight: 700, color: C.mint, baseline: 'middle', maxWidth: 340 });
      if (phase === 'approve') {
        const st = (id: string) => ({ focused: nav.isFocused(id), t: time, pressed: nav.pressed(id) });
        const glyph = (key: string, pad: string) => device === 'touch' ? undefined
          : (c: CanvasRenderingContext2D, x: number, y: number, size: number) => { drawGlyph(c, device, key, pad, x - size / 2, y, size); };
        drawButton(ctx, chips.yes, t('title.yes'), st('yes'), { primary: true, accent: C.mint, size: 28, icon: glyph('Y', 'Y') });
        drawButton(ctx, chips.no, t('title.no'), st('no'), { size: 28, icon: glyph('N', 'X') });
      } else if (seen && phase !== 'answered' && !skipping) {
        const k = device === 'touch' ? 'title.skipTouch' : device === 'gamepad' ? 'title.skipPad' : 'title.skip';
        drawText(ctx, t(k), 640, cy + 1, { size: 22, align: 'center', baseline: 'middle', color: dimInk() });
      }
      drawLangPill(ctx, PILL, s.settings.lang, { focused: false, t: time });
      if (skipping) drawFade(ctx, out.progress);
      else drawIris(ctx, out.progress, chips.yes.x + chips.yes.w / 2, chips.yes.y + chips.yes.h / 2);
      drawFade(ctx, 1 - Math.min(1, time / 0.4));
    },
  };
}

