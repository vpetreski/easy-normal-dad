// Menu: the animated logo, three difficulty cards (Easy, Normal, Dad — "Dad has not won."), best times, a
// continue-from-room picker, and the Settings, Achievements and Credits panels.
import type { Difficulty, InputFrame, Lang, Rect, Scene, SceneParams, Services } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';
import { clamp, easeOutBack, easeOutCubic } from '../engine/math';
import { LEVELS } from '../levels';
import {
  ACHIEVEMENTS, FocusNav, Outro, UI_COLORS as C, drawAchievementIcon, drawBackdrop, drawButton, drawChoice, drawFade,
  drawFocusRing, drawIris, drawMachineIcon, drawPanel, drawParagraph, drawSlider, drawSockIcon, drawText, drawToggle,
  formatTime, layoutGrid, layoutRow, roundRect, syncTheme, type Focusable, type NavEvent,
} from '../ui';
import { drawLangPill, hitRect } from '../ui/widgets';
import { langShortcut, toggleLang } from '../ui/uiinput';
import { DIFF_COLOR, dimInk, faintInk, highContrast, reducedMotion } from '../ui/theme';
import { drawLock } from '../ui/icons';
import { wrapText, applyFont } from '../ui/text';
import { initialDevice, trackDevice, type Device } from './common';

type Panel = null | 'settings' | 'achievements' | 'rooms';

const DIFFS: Difficulty[] = ['easy', 'normal', 'dad'];
const CARD_W = 340, CARD_H = 300, CARD_Y = 200;
const CARD_X = layoutRow(3, CARD_W, 36, 0, VIEW_W);
const BTN_W = 270, BTN_H = 84, BTN_Y = 528;
const BTN_X = layoutRow(3, BTN_W, 26, 0, VIEW_W);
const MAIN_BUTTONS = ['settings', 'achievements', 'credits'] as const;
const LANG_PILL: Rect = { x: VIEW_W / 2 - 80, y: 634, w: 160, h: 64 };

const SETTINGS_PANEL: Rect = { x: 220, y: 14, w: 840, h: 692 };
const ACH_PANEL: Rect = { x: 30, y: 14, w: 1220, h: 692 };
/** Every sub-screen has its Back button in the header, top right, always visible and tappable. */
const backIn = (p: Rect): Rect => ({ x: p.x + p.w - 36 - 200, y: p.y + 22, w: 200, h: 76 });
const SETTING_ROWS = ['lang', 'master', 'music', 'sfx', 'reducedMotion', 'highContrast'] as const;

export function createMenuScene(s: Services, _p: SceneParams): Scene {
  const t = (k: string, v?: Record<string, string | number>) => s.t(k, v);
  let time = 0;
  let panel: Panel = null;
  let panelT = 0;
  let roomsFor: Difficulty = 'normal';
  let device: Device = initialDevice();
  let introKind: 'iris' | 'fade' = 'fade';
  const out = new Outro(0.4);
  let next: (() => void) | null = null;
  const main = new FocusNav(s);
  const sub = new FocusNav(s);

  const cardRect = (i: number): Rect => ({ x: CARD_X[i]!, y: CARD_Y, w: CARD_W, h: CARD_H });
  const mainItems = (): Focusable[] => [
    ...DIFFS.map((d, i) => ({ id: d, rect: cardRect(i), kind: 'card' as const })),
    ...MAIN_BUTTONS.map((b, i) => ({ id: b, rect: { x: BTN_X[i]!, y: BTN_Y, w: BTN_W, h: BTN_H }, kind: 'button' as const })),
    { id: 'lang', rect: LANG_PILL, kind: 'button' as const },
  ];
  main.set(mainItems(), s.settings.lastDifficulty);

  // ── panels' layouts
  const settingRect = (i: number): Rect => ({ x: SETTINGS_PANEL.x + 36, y: SETTINGS_PANEL.y + 120 + i * 92, w: SETTINGS_PANEL.w - 72, h: 84 });
  const settingsBack = backIn(SETTINGS_PANEL);
  const achBack = backIn(ACH_PANEL);
  const achCells = layoutGrid(ACHIEVEMENTS.length, 5, 228, 272, 12, { x: ACH_PANEL.x, y: ACH_PANEL.y + 112, w: ACH_PANEL.w, h: 566 });
  const roomCount = (d: Difficulty) => clamp(s.progress.unlocked[d] ?? 0, 0, Math.max(0, LEVELS.length - 1)) + 1;
  const roomsPanel = (): Rect => {
    const h = 140 + roomCount(roomsFor) * 94 + 20;
    return { x: VIEW_W / 2 - 360, y: (VIEW_H - h) / 2, w: 720, h };
  };
  const roomRect = (i: number): Rect => {
    const p = roomsPanel();
    return { x: p.x + 40, y: p.y + 130 + i * 94, w: p.w - 80, h: 84 };
  };

  const openPanel = (p: Panel) => {
    panel = p;
    panelT = 0;
    if (p === 'settings') {
      sub.set([
        ...SETTING_ROWS.map((id, i) => ({
          id, rect: settingRect(i),
          kind: (id === 'lang' ? 'choice' : id === 'reducedMotion' || id === 'highContrast' ? 'toggle' : 'slider') as Focusable['kind'],
          options: id === 'lang' ? 2 : undefined,
        })),
        { id: 'back', rect: settingsBack, kind: 'button' },
      ], 'lang');
    } else if (p === 'achievements') {
      sub.set([{ id: 'back', rect: achBack, kind: 'button' }], 'back');
    } else if (p === 'rooms') {
      const n = roomCount(roomsFor);
      const items: Focusable[] = Array.from({ length: n }, (_, i) => ({ id: `room${i}`, rect: roomRect(i), kind: 'button' }));
      items.push({ id: 'back', rect: backIn(roomsPanel()), kind: 'button' });
      sub.set(items, `room${n - 1}`);
    }
  };

  const closePanel = () => {
    const was = panel;
    panel = null;
    if (was === 'rooms') main.focus(roomsFor);
    else if (was) main.focus(was);
  };

  const go = (fn: () => void) => {
    if (out.running) return;
    next = fn;
    out.start();
  };

  const startGame = (d: Difficulty, levelIndex: number) => {
    s.saveSettings({ lastDifficulty: d });
    go(() => s.goto('game', { difficulty: d, levelIndex }));
  };

  const onMain = (ev: NavEvent) => {
    if (ev.type !== 'activate') return;
    const id = ev.id;
    if (id === 'easy' || id === 'normal' || id === 'dad') {
      if ((s.progress.unlocked[id] ?? 0) > 0 && LEVELS.length > 1) {
        roomsFor = id;
        openPanel('rooms');
      } else startGame(id, 0);
    } else if (id === 'settings') openPanel('settings');
    else if (id === 'achievements') openPanel('achievements');
    else if (id === 'credits') go(() => s.goto('credits'));
    else if (id === 'lang') toggleLang(s);
  };

  const onSettings = (ev: NavEvent) => {
    if (ev.type === 'back' || (ev.type === 'activate' && ev.id === 'back')) return closePanel();
    const set = s.settings;
    if (ev.type === 'adjust' || ev.type === 'set' || ev.type === 'activate') {
      const id = ev.id;
      if (id === 'lang') {
        const langs: Lang[] = ['en', 'es'];
        const lang: Lang = ev.type === 'set' ? langs[ev.index ?? 0] ?? 'en' : set.lang === 'en' ? 'es' : 'en';
        if (lang !== set.lang) s.saveSettings({ lang });
      } else if (id === 'master' || id === 'music' || id === 'sfx') {
        let v = set[id];
        if (ev.type === 'adjust') v = clamp(Math.round((v + ev.dir * 0.1) * 10) / 10, 0, 1);
        else if (ev.type === 'set') v = clamp(ev.value, 0, 1);
        else return;
        s.saveSettings({ [id]: v });
        if (id === 'sfx' || id === 'master') s.audio.sfx('uiMove');
      } else if (id === 'reducedMotion' || id === 'highContrast') {
        s.saveSettings({ [id]: !set[id] });
      }
    }
  };

  // ?debug: the screen, the focus and every tap target (tests check they are finger-sized)
  s.bridge.state = () => ({
    panel, focus: panel ? sub.current?.id : main.current?.id, lang: s.settings.lang,
    targets: (panel ? sub.items : main.items).map((x) => ({ id: x.id, ...hitRect(x.rect) })),
  });

  return {
    enter(from?: string) {
      introKind = from === 'title' ? 'iris' : 'fade';
      s.audio.playMusic('title', 1);
    },
    update(dt: number, input: InputFrame) {
      time += dt;
      panelT += dt;
      device = trackDevice(device, input);
      langShortcut(s);
      if (out.running) {
        if (out.update(dt)) next?.();
        return;
      }
      if (time < 0.25) return;
      if (panel === null) {
        const ev = main.update(dt, input);
        if (ev) onMain(ev);
      } else {
        const ev = sub.update(dt, input);
        if (!ev) return;
        if (panel === 'settings') onSettings(ev);
        else if (panel === 'achievements') {
          if (ev.type === 'back' || ev.type === 'activate') closePanel();
        } else if (panel === 'rooms') {
          if (ev.type === 'back' || (ev.type === 'activate' && ev.id === 'back')) closePanel();
          else if (ev.type === 'activate') startGame(roomsFor, Number(ev.id.slice(4)));
        }
      }
    },
    render(ctx) {
      syncTheme(s.settings);
      drawBackdrop(ctx, time, { lampX: 180, lampY: 70 });
      drawLogo(ctx, time);
      drawText(ctx, t('menu.tagline'), VIEW_W / 2, 172, { size: 22, align: 'center', color: dimInk(), shadow: true });
      const dim = panel ? 0.35 : 1;
      ctx.save();
      ctx.globalAlpha = dim;
      DIFFS.forEach((d, i) => drawCard(ctx, d, i));
      MAIN_BUTTONS.forEach((b, i) => {
        drawButton(ctx, { x: BTN_X[i]!, y: BTN_Y, w: BTN_W, h: BTN_H }, t(`menu.${b}`), {
          focused: !panel && main.isFocused(b), t: time, pressed: main.pressed(b),
        }, { size: 28 });
      });
      drawLangPill(ctx, LANG_PILL, s.settings.lang, { focused: !panel && main.isFocused('lang'), t: time });
      // footer
      const hint = device === 'touch' ? t('menu.hintTouch') : device === 'gamepad' ? t('menu.hintPad') : t('menu.hintKeys');
      drawText(ctx, hint, 30, VIEW_H - 26, { size: 22, color: dimInk(), maxWidth: LANG_PILL.x - 50 });
      drawText(ctx, `✻ ${t('menu.madeWith')}`, VIEW_W - 30, VIEW_H - 26, { size: 22, color: dimInk(), align: 'right', maxWidth: VIEW_W - LANG_PILL.x - LANG_PILL.w - 50 });
      ctx.restore();
      if (panel) {
        ctx.fillStyle = highContrast() ? 'rgba(0,0,0,0.8)' : 'rgba(8,6,14,0.55)';
        ctx.fillRect(0, 0, VIEW_W, VIEW_H);
        const k = reducedMotion() ? 1 : easeOutBack(Math.min(1, panelT / 0.28));
        ctx.save();
        ctx.globalAlpha = reducedMotion() ? Math.min(1, panelT / 0.2) : 1;
        ctx.translate(VIEW_W / 2, VIEW_H / 2);
        ctx.scale(0.92 + 0.08 * k, 0.92 + 0.08 * k);
        ctx.translate(-VIEW_W / 2, -VIEW_H / 2);
        if (panel === 'settings') drawSettings(ctx);
        else if (panel === 'achievements') drawAchievements(ctx);
        else drawRooms(ctx);
        ctx.restore();
      }
      drawFade(ctx, out.progress);
      const inP = 1 - Math.min(1, time / (introKind === 'iris' ? 0.7 : 0.3));
      if (introKind === 'iris') drawIris(ctx, easeOutCubic(inP));
      else drawFade(ctx, inP);
    },
  };

  // ───────────────────────────────── drawing

  function drawLogo(ctx: CanvasRenderingContext2D, tt: number): void {
    const words: [string, string][] = [['EASY', C.mint], [', ', C.ink], ['NORMAL', C.yellow], [', ', C.ink], ['DAD', C.pink]];
    const size = 84;
    applyFont(ctx, { size, weight: 700 });
    const chars: { ch: string; color: string; w: number }[] = [];
    for (const [w, color] of words) for (const ch of w) chars.push({ ch, color, w: ctx.measureText(ch).width });
    const total = chars.reduce((a, c) => a + c.w, 0);
    let x = (VIEW_W - total) / 2;
    const y = 112;
    const rm = reducedMotion();
    // the hero sock to the left, bobbing; the machine peeking in from the right edge
    drawSockIcon(ctx, x - 70, y - 26 + (rm ? 0 : Math.sin(tt * 2.2) * 5), 100, { angle: -0.18 + (rm ? 0 : Math.sin(tt * 1.3) * 0.06), blink: Math.floor(tt * 8) % 41 === 0 });
    const cycle = tt % 7;
    const peek = rm ? 0.5 : cycle < 2.5 ? 0 : cycle < 3.1 ? easeOutCubic((cycle - 2.5) / 0.6) : cycle < 5.4 ? 1 : cycle < 6 ? 1 - easeOutCubic((cycle - 5.4) / 0.6) : 0;
    drawMachineIcon(ctx, VIEW_W + 40 - peek * 100, 108, 120, cycle > 3.6 && cycle < 4.4 ? 'angry' : 'peek', tt, Math.PI);
    chars.forEach((c, i) => {
      const wave = rm ? 0 : Math.sin(tt * 3 - i * 0.45) * 5;
      const drop = rm ? 0 : (1 - easeOutBack(clamp((time - i * 0.04) / 0.45, 0, 1))) * -60;
      drawText(ctx, c.ch, x, y + wave + drop, { size, weight: 700, color: c.color, outline: '#1a1124', outlineWidth: 8, shadow: true });
      x += c.w;
    });
  }

  function drawCard(ctx: CanvasRenderingContext2D, d: Difficulty, i: number): void {
    const r = cardRect(i);
    const focused = !panel && main.isFocused(d);
    const rm = reducedMotion();
    const lift = focused ? (rm ? 0 : -10 - Math.sin(time * 3) * 2) : 0;
    const scale = focused && !rm ? 1.035 : 1;
    const col = DIFF_COLOR[d];
    ctx.save();
    ctx.translate(r.x + r.w / 2, r.y + r.h / 2 + lift);
    ctx.scale(scale, scale);
    ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
    ctx.globalAlpha *= focused || panel ? 1 : 0.86;
    drawPanel(ctx, r, { radius: 22, border: focused ? col : undefined, borderWidth: focused ? 3 : undefined });
    // colour band with the name
    ctx.save();
    roundRect(ctx, r.x, r.y, r.w, r.h, 22);
    ctx.clip();
    ctx.fillStyle = col;
    ctx.globalAlpha *= highContrast() ? 1 : 0.92;
    ctx.fillRect(r.x, r.y, r.w, 66);
    ctx.restore();
    drawText(ctx, t(`menu.${d}`), r.x + 24, r.y + 46, { size: 40, weight: 700, color: C.outline, outline: false });
    // icon
    const ix = r.x + r.w / 2, iy = r.y + 124;
    const bob = rm ? 0 : Math.sin(time * 2 + i) * 3;
    if (d === 'easy') {
      drawSockIcon(ctx, ix - 34, iy + bob, 82, { angle: -0.1 });
      drawSockIcon(ctx, ix + 34, iy - bob, 82, { twin: true, angle: 0.1 });
    } else if (d === 'normal') {
      drawSockIcon(ctx, ix - 44, iy + bob, 80, { angle: -0.08 });
      drawMachineIcon(ctx, ix + 50, iy + 4, 70, 'calm', time, Math.PI);
    } else {
      drawMachineIcon(ctx, ix - 40, iy + 4, 80, 'angry', time, 0);
      // a radiator with the sock peeking out from behind it
      drawSockIcon(ctx, ix + 58, iy - 6 - Math.abs(bob), 60, { twin: true, angle: 0.25 });
      ctx.fillStyle = '#b9c0cf';
      for (let k = 0; k < 5; k++) {
        roundRect(ctx, ix + 30 + k * 12, iy - 10, 9, 54, 4);
        ctx.fill();
      }
      ctx.fillStyle = '#8f97a8';
      ctx.fillRect(ix + 28, iy + 36, 64, 6);
    }
    // description
    drawParagraph(ctx, t(`menu.${d}.desc`), r.x + 22, r.y + 166, r.w - 44, { size: 22, weight: 500, color: C.ink, lineHeight: 27, maxLines: 3 });
    // best time + rooms unlocked
    const best = s.progress.best[d];
    drawText(ctx, t('menu.best', { time: formatTime(best) }), r.x + 22, r.y + r.h - 20, { size: 22, weight: 600, color: best !== null ? C.yellow : dimInk() });
    const unlocked = s.progress.unlocked[d] ?? 0;
    if (unlocked > 0 && LEVELS.length > 1) {
      drawText(ctx, t('menu.unlocked', { n: Math.min(LEVELS.length, unlocked + 1), total: LEVELS.length }), r.x + r.w - 22, r.y + r.h - 20, { size: 22, weight: 600, color: C.mint, align: 'right' });
    }
    ctx.restore();
    if (focused) {
      const fr = { x: r.x + r.w / 2 - (r.w * scale) / 2, y: r.y + r.h / 2 + lift - (r.h * scale) / 2, w: r.w * scale, h: r.h * scale };
      drawFocusRing(ctx, fr, time, 22);
    }
    if (d === 'dad') drawSticker(ctx, r, lift, scale);
  }

  function drawSticker(ctx: CanvasRenderingContext2D, r: Rect, lift: number, scale: number): void {
    const n = s.progress.dadWins;
    const text = n <= 0 ? t('menu.dadSticker') : n === 1 ? t('menu.dadSticker.won') : t('menu.dadSticker.wonMany', { n });
    ctx.save();
    ctx.translate(r.x + r.w - 66 + (scale - 1) * r.w * 0.5, r.y - 4 + lift);
    ctx.rotate(0.12);
    applyFont(ctx, { size: 20, weight: 700 });
    const lines = wrapText(text, 206, (x) => ctx.measureText(x).width);
    const w = 232, h = 26 + lines.length * 24;
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(-w / 2 + 3, -h / 2 + 5, w, h);
    ctx.fillStyle = n > 0 ? '#bff3dc' : '#fff1a8';
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillRect(-26, -h / 2 - 11, 52, 14); // tape
    lines.forEach((l, i) => drawText(ctx, l, 0, -h / 2 + 31 + i * 24, { size: 20, weight: 700, color: '#3a2a1a', align: 'center', outline: false }));
    ctx.restore();
  }

  function drawSettings(ctx: CanvasRenderingContext2D): void {
    const p = SETTINGS_PANEL;
    drawPanel(ctx, p, { radius: 26 });
    drawText(ctx, t('settings.title'), p.x + 40, p.y + 78, { size: 46, weight: 700 });
    const set = s.settings;
    const st = (id: string) => ({ focused: sub.isFocused(id), t: time, pressed: sub.pressed(id) });
    SETTING_ROWS.forEach((id, i) => {
      const r = settingRect(i);
      if (id === 'lang') drawChoice(ctx, r, t('settings.language'), [t('settings.lang.en'), t('settings.lang.es')], set.lang === 'es' ? 1 : 0, st(id));
      else if (id === 'master') drawSlider(ctx, r, t('settings.master'), set.master, st(id));
      else if (id === 'music') drawSlider(ctx, r, t('settings.music'), set.music, st(id));
      else if (id === 'sfx') drawSlider(ctx, r, t('settings.sfx'), set.sfx, st(id));
      else drawToggle(ctx, r, t(`settings.${id}`), set[id], st(id), t('ui.on'), t('ui.off'));
    });
    drawButton(ctx, settingsBack, t('ui.back'), st('back'));
  }

  function drawAchievements(ctx: CanvasRenderingContext2D): void {
    const p = ACH_PANEL;
    drawPanel(ctx, p, { radius: 26 });
    drawText(ctx, t('ach.title'), p.x + 40, p.y + 78, { size: 46, weight: 700 });
    const got = s.progress.achievements;
    drawText(ctx, t('ach.count', { n: got.length, total: ACHIEVEMENTS.length }), achBack.x - 30, p.y + 72, { size: 24, align: 'right', color: C.yellow });
    ACHIEVEMENTS.forEach((id, i) => {
      const c = achCells[i]!;
      const unlocked = got.includes(id);
      ctx.save();
      roundRect(ctx, c.x, c.y, c.w, c.h, 18);
      ctx.fillStyle = unlocked ? (highContrast() ? '#111' : 'rgba(255, 211, 77, 0.09)') : highContrast() ? '#000' : 'rgba(255,255,255,0.035)';
      ctx.fill();
      ctx.lineWidth = highContrast() ? 2 : 1.5;
      ctx.strokeStyle = unlocked ? 'rgba(255, 211, 77, 0.6)' : highContrast() ? '#888' : 'rgba(255,255,255,0.1)';
      ctx.stroke();
      ctx.restore();
      if (unlocked) drawAchievementIcon(ctx, id, c.x + c.w / 2, c.y + 44, 58, time);
      else {
        ctx.save();
        ctx.globalAlpha *= 0.8;
        drawLock(ctx, c.x + c.w / 2, c.y + 44, 48);
        ctx.restore();
      }
      const title = unlocked ? t(`ach.${id}`) : t('ach.locked');
      applyFont(ctx, { size: 24, weight: 700 });
      const tl = wrapText(title, c.w - 20, (x) => ctx.measureText(x).width).slice(0, 2);
      tl.forEach((l, k) => drawText(ctx, l, c.x + c.w / 2, c.y + 104 + k * 27, { size: 24, weight: 700, align: 'center', color: unlocked ? C.ink : dimInk() }));
      applyFont(ctx, { size: 22, weight: 500 });
      const dl = wrapText(t(`ach.${id}.desc`), c.w - 20, (x) => ctx.measureText(x).width).slice(0, 5);
      dl.forEach((l, k) => drawText(ctx, l, c.x + c.w / 2, c.y + 112 + tl.length * 27 + k * 25, { size: 22, weight: 500, align: 'center', color: unlocked ? dimInk() : faintInk() }));
    });
    drawButton(ctx, achBack, t('ui.back'), { focused: sub.isFocused('back'), t: time, pressed: sub.pressed('back') });
  }

  function drawRooms(ctx: CanvasRenderingContext2D): void {
    const p = roomsPanel();
    drawPanel(ctx, p, { radius: 26 });
    drawText(ctx, t('menu.chooseRoom'), p.x + 40, p.y + 62, { size: 36, weight: 700, maxWidth: p.w - 300 });
    drawText(ctx, t(`menu.${roomsFor}`), p.x + 40, p.y + 100, { size: 24, weight: 700, color: DIFF_COLOR[roomsFor] });
    const n = roomCount(roomsFor);
    for (let i = 0; i < n; i++) {
      const lvl = LEVELS[i];
      const name = lvl ? lvl.name[s.settings.lang] : '';
      const label = i === 0 ? `${t('menu.fromTop')} · ${name}` : t('menu.room', { n: i + 1, name });
      drawButton(ctx, roomRect(i), label, { focused: sub.isFocused(`room${i}`), t: time, pressed: sub.pressed(`room${i}`) }, { size: 26, primary: i === n - 1, accent: DIFF_COLOR[roomsFor] });
    }
    const back = sub.items.find((x) => x.id === 'back');
    if (back) drawButton(ctx, back.rect, t('ui.back'), { focused: sub.isFocused('back'), t: time, pressed: sub.pressed('back') });
  }
}
