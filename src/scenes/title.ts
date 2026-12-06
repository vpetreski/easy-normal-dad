// Title = plan mode. A terminal types the brief, Claude thinks and shows a plan ("One HTML file" struck through:
// "Okay, maybe a few files"), the brother adds the scream, then "Approve plan? (y/n)". y → menu; n → "Too late.
// The kids already pressed yes." → menu. After the first full view, any key skips (localStorage end.seenIntro).
import type { InputFrame, Rect, Scene, SceneParams, Services } from '../contracts';
import {
  FocusNav, Outro, Terminal, UI_COLORS as C, drawBackdrop, drawButton, drawFade, drawIris, drawText, syncTheme,
} from '../ui';
import { faintInk } from '../ui/theme';
import { hasSeenIntro, initialDevice, markIntroSeen, trackDevice, type Device } from './common';

type Phase = 'intro' | 'approve' | 'answered';

const WIN: Rect = { x: 70, y: 22, w: 1140, h: 676 };

export function createTitleScene(s: Services, _p: SceneParams): Scene {
  const t = (k: string, v?: Record<string, string | number>) => s.t(k, v);
  const term = new Terminal(s);
  const seen = hasSeenIntro();
  let phase: Phase = 'intro';
  let time = 0;
  let device: Device = initialDevice();
  let answer: 'y' | 'n' | null = null;
  const out = new Outro(0.6);
  let skipping = false;
  const nav = new FocusNav(s);
  const chips: Record<'yes' | 'no', Rect> = {
    yes: { x: WIN.x + WIN.w - 360, y: WIN.y + WIN.h - 122, w: 150, h: 52 },
    no: { x: WIN.x + WIN.w - 196, y: WIN.y + WIN.h - 122, w: 150, h: 52 },
  };

  term
    .wait(0.7)
    .type(t('title.brief'))
    .think(2.1, [t('title.thinking'), t('title.pairing')], t('title.thought', { n: 2 }))
    .say(t('title.reply'))
    .wait(0.2)
    .box(t('title.planTitle'))
    .item(t('title.plan1'), false, 0.7)
    .strike(0, t('title.plan1b'))
    .item(t('title.plan2'))
    .item(t('title.plan3'))
    .item(t('title.plan4'), false, 0.9)
    .type(t('title.son'), t('title.sonCaption'))
    .think(1.2, [t('title.updating')], t('title.thought', { n: 1 }))
    .item(t('title.plan5'), true, 0.3)
    .say(t('title.reply2'))
    .wait(0.3)
    .ask(t('title.approve'))
    .call(() => {
      phase = 'approve';
      markIntroSeen();
      nav.set([
        { id: 'yes', rect: chips.yes, kind: 'button' },
        { id: 'no', rect: chips.no, kind: 'button' },
      ], 'yes');
    });

  s.bridge.state = () => ({ phase, answer, seen });

  const choose = (a: 'y' | 'n') => {
    if (phase !== 'approve') return;
    phase = 'answered';
    answer = a;
    term.answer(a);
    if (a === 'y') {
      s.audio.sfx('promptYes');
      term.wait(0.25).say(t('title.approved'), C.green).wait(0.5).call(() => out.start());
    } else {
      s.audio.sfx('promptNo');
      term.wait(0.35).say(t('title.tooLate'), C.yellow).wait(1.5).call(() => out.start());
    }
  };

  return {
    enter() {
      s.audio.playMusic('title', 1.2);
    },
    update(dt: number, input: InputFrame) {
      time += dt;
      device = trackDevice(device, input);
      term.update(dt);
      if (phase === 'approve') {
        if (input.noPressed) choose('n');
        else if (input.yesPressed && !input.confirmPressed) choose('y');
        else {
          const ev = nav.update(dt, input);
          if (ev?.type === 'activate') choose(ev.id === 'yes' ? 'y' : 'n');
          else if (ev?.type === 'back') choose('n');
          else if (seen && input.anyPressed && !input.tap && !input.leftPressed && !input.rightPressed && !input.confirmPressed) {
            skipping = true;
            out.duration = 0.35;
            out.start();
          }
        }
      } else if (phase === 'intro' && seen && time > 0.3 && input.anyPressed && !skipping) {
        skipping = true;
        out.duration = 0.35;
        out.start();
      }
      if (out.update(dt)) s.goto('menu');
    },
    render(ctx) {
      syncTheme(s.settings);
      drawBackdrop(ctx, time, { lampX: 160, lampY: 80, warmth: 0.7 });
      term.render(ctx, WIN, {
        title: t('title.window'),
        fontSize: 18,
        cursor: true,
        footer: (c, x, y) => {
          c.fillStyle = C.mint;
          c.fillRect(x, y - 13, 4, 14);
          c.fillRect(x + 8, y - 13, 4, 14);
          drawText(c, t('title.planMode'), x + 22, y, { font: 'mono', size: 16, weight: 700, color: C.mint });
          c.font = '700 16px "JetBrains Mono", monospace';
          const w = c.measureText(t('title.planMode')).width;
          drawText(c, t('title.planModeHint'), x + 34 + w, y, { font: 'mono', size: 16, color: faintInk() });
        },
      });
      // welcome header line, like the real tool's banner
      drawText(ctx, `✻ ${t('title.welcome')}`, WIN.x + WIN.w - 24, WIN.y + 19, {
        font: 'mono', size: 16, weight: 700, color: C.orange, align: 'right', baseline: 'middle',
      });
      if (phase === 'approve') {
        const st = (id: string) => ({ focused: nav.isFocused(id), t: time, pressed: nav.pressed(id) });
        drawButton(ctx, chips.yes, t('title.yes'), st('yes'), { primary: true, accent: C.mint, size: 22 });
        drawButton(ctx, chips.no, t('title.no'), st('no'), { size: 22 });
      }
      if (seen && phase !== 'answered' && !skipping) {
        drawText(ctx, device === 'touch' ? t('title.skipTouch') : t('title.skip'), WIN.x + WIN.w - 24, WIN.y + WIN.h - 24, {
          size: 16, align: 'right', color: faintInk(), alpha: 0.9, font: 'mono',
        });
      }
      if (skipping) drawFade(ctx, out.progress);
      else drawIris(ctx, out.progress, chips.yes.x + 75, chips.yes.y + 26);
      drawFade(ctx, 1 - Math.min(1, time / 0.4));
    },
  };
}
