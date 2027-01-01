// Win: the reunion cinematic (two socks spin together, hearts, confetti, a cheer), the results card ("Final cut"),
// then the ending terminal: "> we are all tired" and Claude's reply about the head massage. → credits.
import type { InputFrame, Rect, RunResult, Scene, SceneParams, Services, SockPose } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';
import { clamp, easeInOutCubic, easeOutBack, easeOutCubic, lerp } from '../engine/math';
import {
  FocusNav, Outro, Terminal, UI_COLORS as C, drawBackdrop, drawButton, drawFade, drawHeart, drawPanel, drawSockIcon, drawText,
  formatScore, formatTime, roundRect, syncTheme,
} from '../ui';
import { CelebrationParticles, drawBigSock } from '../ui/artbridge';
import { DIFF_COLOR, dimInk, highContrast, reducedMotion } from '../ui/theme';
import { hitRect } from '../ui/widgets';
import { langShortcut } from '../ui/uiinput';

type Phase = 'reunion' | 'results' | 'ending';

const MEET = 1.3, ORBIT_END = 3.4, RESULTS_AT = 4.8;
const CARD: Rect = { x: 540, y: 70, w: 660, h: 580 };
const TERM: Rect = { x: 150, y: 110, w: 980, h: 400 };

const DEMO: RunResult = {
  difficulty: 'normal', time: 312.4, score: 4820, takesUsed: 3, itemsFound: 34, itemsTotal: 40, promptsAnswered: 2, completed: true,
};

export function createWinScene(s: Services, p: SceneParams): Scene {
  const t = (k: string, v?: Record<string, string | number>) => s.t(k, v);
  const r: RunResult = p.result ?? { ...DEMO, difficulty: s.settings.lastDifficulty };
  let time = 0;
  let phase: Phase = 'reunion';
  let phaseT = 0;
  const fx = new CelebrationParticles();
  const nav = new FocusNav(s);
  const term = new Terminal(s);
  const out = new Outro(0.6);
  let met = false, cheered = false;
  let scoreShown = 0;

  // display only: the game scene already saved the progress (progressAfterRun decides records)
  const newRecord = r.newRecord === true;
  const best = s.progress.best[r.difficulty];

  const continueBtn: Rect = { x: CARD.x + CARD.w / 2 - 140, y: CARD.y + CARD.h - 100, w: 280, h: 84 };
  const creditsBtn: Rect = { x: TERM.x + TERM.w - 320, y: TERM.y + TERM.h + 26, w: 320, h: 84 };

  const toResults = () => {
    if (phase !== 'reunion') return;
    phase = 'results';
    phaseT = 0;
    nav.set([{ id: 'continue', rect: continueBtn, kind: 'button' }], 'continue');
  };
  const toEnding = () => {
    phase = 'ending';
    phaseT = 0;
    s.audio.playMusic('credits', 3);
    // from functions, so a language switch mid-ending re-renders the lines in the new language
    term.wait(0.6).type(() => t('win.ending')).think(1.8, [() => t('title.thinking')], () => t('title.thought', { n: 2 })).say(() => t('win.endingReply')).call(() => {
      nav.set([{ id: 'credits', rect: creditsBtn, kind: 'button' }], 'credits');
    });
    nav.set([], undefined);
  };

  s.bridge.state = () => ({ phase, newRecord, result: r, targets: nav.items.map((x) => ({ id: x.id, ...hitRect(x.rect) })) });

  const pose = (variant: 'hero' | 'pair', x: number, y: number, vx: number, tt: number): SockPose => ({
    x, y, angle: variant === 'hero' ? 0 : Math.PI, vx, vy: 0, t: tt, dashing: false, hidden: false, scared: 0, caught: false, variant, happy: tt > MEET,
  });

  return {
    enter() {
      s.audio.stopMusic(0.4);
      s.audio.setTension(0);
    },
    update(dt: number, input: InputFrame) {
      time += dt;
      phaseT += dt;
      fx.update(dt);
      if (langShortcut(s)) input = { ...input, anyPressed: false };
      if (out.running) {
        if (out.update(dt)) s.goto('credits');
        return;
      }
      if (phase === 'reunion') {
        if (!met && time >= MEET) {
          met = true;
          s.audio.sfx('reunion');
          s.audio.playMusic('victory', 0.2);
          fx.emit('heart', VIEW_W / 2, 380, 14, 220);
        }
        if (!cheered && time >= MEET + 0.35) {
          cheered = true;
          s.audio.sfx('cheer');
          fx.emit('confetti', 380, 260, 60, 420);
          fx.emit('confetti', 900, 260, 60, 420);
        }
        if (met && !reducedMotion() && Math.random() < dt * 3) fx.emit('heart', VIEW_W / 2 + (Math.random() - 0.5) * 120, 360, 1, 120);
        if (time >= RESULTS_AT || (time > 1 && (input.confirmPressed || input.tap || input.backPressed))) {
          if (!met) {
            met = cheered = true;
            s.audio.playMusic('victory', 0.2);
          }
          toResults();
        }
      } else if (phase === 'results') {
        scoreShown = Math.min(r.score, scoreShown + Math.max(40, r.score) * dt * 0.9);
        if (Math.random() < dt * 1.2 && !reducedMotion()) fx.emit('heart', 290 + (Math.random() - 0.5) * 80, 380, 1, 100);
        if (phaseT < 0.4) return;
        const ev = nav.update(dt, input);
        if (ev?.type === 'activate' || ev?.type === 'back') toEnding();
      } else {
        term.update(dt);
        if (phaseT < 0.6) return;
        if (term.idle) {
          const ev = nav.update(dt, input);
          if (ev?.type === 'activate' || ev?.type === 'back' || (input.anyPressed && !input.tap && !ev)) out.start();
        } else if (input.confirmPressed || input.tap) {
          term.finish();
          nav.set([{ id: 'credits', rect: creditsBtn, kind: 'button' }], 'credits');
        }
      }
    },
    render(ctx) {
      syncTheme(s.settings);
      drawBackdrop(ctx, time, { lampX: 640, lampY: 90, warmth: 1.1 });
      if (phase !== 'ending') drawSocks(ctx);
      fx.draw(ctx, (c, x, y, sz) => drawHeart(c, x, y, sz));
      if (phase === 'reunion') {
        const k = clamp((time - (MEET + 0.5)) / 0.5, 0, 1);
        if (k > 0) {
          const sc = reducedMotion() ? 1 : easeOutBack(k);
          ctx.save();
          ctx.globalAlpha = k;
          ctx.translate(VIEW_W / 2, 150);
          ctx.scale(sc, sc);
          drawText(ctx, t('win.reunited'), 0, 0, { size: 84, weight: 700, align: 'center', color: C.pink, outline: '#1a1124', outlineWidth: 8, shadow: true });
          ctx.restore();
          drawText(ctx, t('win.sub'), VIEW_W / 2, 210, { size: 26, align: 'center', color: dimInk(), alpha: k, shadow: true });
        }
        if (cheered) drawText(ctx, t('win.cheer'), VIEW_W / 2, 680, { size: 20, align: 'center', shadow: true, color: '#ffe9a8' });
      } else if (phase === 'results') drawResults(ctx);
      else drawEnding(ctx);
      drawFade(ctx, out.progress);
      drawFade(ctx, 1 - Math.min(1, time / 0.5));
    },
  };

  function drawSocks(ctx: CanvasRenderingContext2D): void {
    const cx = VIEW_W / 2, cy = 420;
    let hx: number, hy: number, px: number, py: number, vx = 0;
    const rm = reducedMotion();
    if (time < MEET) {
      const k = easeInOutCubic(time / MEET);
      hx = lerp(150, cx - 46, k);
      px = lerp(VIEW_W - 150, cx + 46, k);
      const hop = rm ? 0 : Math.abs(Math.sin(time * 9)) * -26;
      hy = cy + hop;
      py = cy + hop;
      vx = 300;
    } else if (time < ORBIT_END && !rm) {
      const k = (time - MEET) / (ORBIT_END - MEET);
      const a = easeInOutCubic(k) * Math.PI * 4;
      const rad = lerp(46, 40, k);
      hx = cx - Math.cos(a) * rad;
      hy = cy - Math.sin(a) * rad * 0.45 - Math.sin(k * Math.PI) * 50;
      px = cx + Math.cos(a) * rad;
      py = cy + Math.sin(a) * rad * 0.45 - Math.sin(k * Math.PI) * 50;
      vx = Math.sin(a) * 200;
    } else {
      const sway = rm ? 0 : Math.sin(time * 2) * 3;
      hx = cx - 40;
      px = cx + 40;
      hy = cy + sway;
      py = cy - sway;
    }
    // slide to the left of the results card
    if (phase === 'results') {
      const k = easeOutCubic(Math.min(1, phaseT / 0.6));
      hx = lerp(hx, 250, k);
      px = lerp(px, 330, k);
    }
    // floor shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse((hx + px) / 2, cy + 64, 120, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    drawBigSock(ctx, pose('hero', hx, hy, vx, time), 3.4);
    drawBigSock(ctx, pose('pair', px, py, -vx, time), 3.4);
    if (time > MEET) {
      const pulse = rm ? 1 : 1 + Math.sin(time * 6) * 0.12;
      drawHeart(ctx, (hx + px) / 2, Math.min(hy, py) - 100, 34 * pulse, C.pink);
    }
  }

  function drawResults(ctx: CanvasRenderingContext2D): void {
    const k = reducedMotion() ? Math.min(1, phaseT / 0.25) : easeOutBack(Math.min(1, phaseT / 0.45));
    ctx.save();
    if (reducedMotion()) ctx.globalAlpha = k;
    else ctx.translate((1 - k) * 500, 0);
    drawPanel(ctx, CARD, { radius: 28 });
    drawText(ctx, t('win.results'), CARD.x + 44, CARD.y + 74, { size: 46, weight: 700 });
    const dname = t(`menu.${r.difficulty}`);
    ctx.font = '700 20px Fredoka, system-ui, sans-serif';
    const dw = ctx.measureText(dname).width + 28;
    roundRect(ctx, CARD.x + 44, CARD.y + 94, dw, 32, 16);
    ctx.fillStyle = DIFF_COLOR[r.difficulty];
    ctx.fill();
    drawText(ctx, dname, CARD.x + 44 + dw / 2, CARD.y + 111, { size: 20, weight: 700, align: 'center', baseline: 'middle', color: C.outline });
    const rows: [string, string, string?][] = [
      [t('win.time'), formatTime(r.time)],
      [t('win.score'), formatScore(scoreShown), C.yellow],
      [t('win.items'), `${r.itemsFound}/${r.itemsTotal}`],
      [t('win.takes'), String(r.takesUsed)],
      [t('win.prompts'), String(r.promptsAnswered)],
      [t('win.best'), formatTime(best), newRecord ? C.mint : undefined],
    ];
    rows.forEach(([label, value, color], i) => {
      const y = CARD.y + 168 + i * 47;
      const appear = reducedMotion() ? 1 : clamp((phaseT - 0.3 - i * 0.09) / 0.25, 0, 1);
      ctx.save();
      ctx.globalAlpha *= appear;
      if (i % 2 === 0) {
        ctx.fillStyle = highContrast() ? '#111' : 'rgba(255,255,255,0.035)';
        ctx.fillRect(CARD.x + 30, y - 31, CARD.w - 60, 44);
      }
      drawText(ctx, label, CARD.x + 48, y, { size: 24, weight: 500, color: dimInk() });
      drawText(ctx, value, CARD.x + CARD.w - 48, y, { size: 26, weight: 700, align: 'right', color: color ?? C.ink, font: i === 1 ? 'display' : 'mono' });
      ctx.restore();
    });
    if (r.difficulty === 'dad' && r.fullRun !== false) {
      // the first Dad win "has never happened"; after that the line counts, like the menu sticker
      const wins = s.progress.dadWins;
      const line = wins >= 2 ? t('win.dadLine.again', { n: wins }) : t('win.dadLine');
      drawText(ctx, line, CARD.x + CARD.w / 2, CARD.y + 450, { size: 26, weight: 700, align: 'center', color: C.pink });
    }
    drawButton(ctx, continueBtn, t('ui.continue'), { focused: nav.isFocused('continue'), t: time, pressed: nav.pressed('continue') }, { primary: true, accent: C.pink });
    if (newRecord) drawRibbon(ctx);
    ctx.restore();
  }

  function drawRibbon(ctx: CanvasRenderingContext2D): void {
    const k = reducedMotion() ? 1 : easeOutBack(clamp((phaseT - 0.9) / 0.4, 0, 1));
    if (k <= 0) return;
    ctx.save();
    ctx.translate(CARD.x + CARD.w - 70, CARD.y + 58);
    ctx.rotate(0.42);
    ctx.scale(k, k);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-130, -20 + 5, 260, 44);
    ctx.fillStyle = C.mint;
    ctx.fillRect(-130, -20, 260, 44);
    drawText(ctx, t('win.newRecord'), 0, 3, { size: 24, weight: 700, align: 'center', baseline: 'middle', color: C.outline });
    ctx.restore();
  }

  function drawEnding(ctx: CanvasRenderingContext2D): void {
    const k = Math.min(1, phaseT / 0.5);
    ctx.save();
    ctx.globalAlpha = k;
    ctx.fillStyle = 'rgba(8,6,14,0.5)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    term.render(ctx, TERM, { title: t('title.window'), fontSize: 22, cursor: true });
    // the two socks, done for the day, leaning on each other
    const sway = reducedMotion() ? 0 : Math.sin(time * 1.2) * 2;
    ctx.fillStyle = 'rgba(0,0,0,0.3)';
    ctx.beginPath();
    ctx.ellipse(300, 668, 80, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    drawSockIcon(ctx, 272, 620 + sway, 84, { angle: 0.14, blink: true });
    drawSockIcon(ctx, 328, 620 - sway, 84, { twin: true, angle: -0.14, blink: true });
    for (let i = 0; i < 3; i++) {
      const z = reducedMotion() ? i / 3 : (time * 0.35 + i / 3) % 1;
      drawText(ctx, 'z', 340 + z * 26, 560 - z * 50, { size: 16 + z * 8, weight: 700, color: dimInk(), alpha: 1 - z });
    }
    if (term.idle) {
      drawButton(ctx, creditsBtn, t('win.toCredits'), { focused: nav.isFocused('credits'), t: time, pressed: nav.pressed('credits') }, { primary: true, accent: C.yellow });
    }
    ctx.restore();
    void VIEW_H;
  }
}
