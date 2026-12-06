import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AchievementId, InputFrame, PermissionPromptSpec, Services } from '../../src/contracts';
import { emptyInput } from '../../src/engine/input';
import { hasString, registerStrings, translate } from '../../src/ui/i18n';
import { ACHIEVEMENTS, STRINGS, TIP_COUNT } from '../../src/ui/strings';
import { formatScore, formatTime, wrapText } from '../../src/ui/text';
import { MIN_TAP, hitRect, hitTest, layoutGrid, layoutRow, nextInDirection, shade, sliderTrack, sliderValueAt, type Focusable } from '../../src/ui/widgets';
import { langShortcut, toggleLang } from '../../src/ui/uiinput';
import { PermissionPrompt, promptHeader } from '../../src/ui/prompt';
import { rollScore } from '../../src/ui/hud';
import { Terminal } from '../../src/ui/terminal';
import { Toasts } from '../../src/ui/toasts';
import { GAME_STRINGS } from '../../src/game/strings';
import { LEVELS } from '../../src/levels';

const ALL_IDS: AchievementId[] = [
  'first-pair', 'take-four', 'no-pizza', 'no-dependencies', 'lint-collector', 'ghost-sock', 'speed-sock', 'dad-won',
  'yes-man', 'hall-of-socks',
];

describe('i18n strings table', () => {
  it('has English and Spanish for every key, never empty', () => {
    for (const [key, v] of Object.entries(STRINGS)) {
      expect(v.en, `${key}.en`).toBeTruthy();
      expect(v.es, `${key}.es`).toBeTruthy();
      expect(v.en.trim(), key).toBe(v.en);
    }
  });

  it('keeps the {vars} the same in both languages', () => {
    const vars = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [key, v] of Object.entries(STRINGS)) expect(vars(v.es), key).toEqual(vars(v.en));
  });

  it('substitutes variables and falls back to English, then the key', () => {
    expect(translate('en', 'menu.best', { time: '1:02.3' })).toBe('Best: 1:02.3');
    expect(translate('es', 'menu.best', { time: '1:02.3' })).toBe('Récord: 1:02.3');
    expect(translate('es', 'hud.scene', { n: 3 })).toBe('ESCENA 3');
    registerStrings({ 'test.onlyEn': { en: 'Only English', es: '' } });
    expect(translate('es', 'test.onlyEn')).toBe('Only English');
    expect(translate('en', 'no.such.key')).toBe('no.such.key');
  });

  it('names and describes every achievement in both languages', () => {
    expect([...ACHIEVEMENTS].sort()).toEqual([...ALL_IDS].sort());
    for (const id of ALL_IDS) {
      for (const key of [`ach.${id}`, `ach.${id}.desc`]) {
        expect(hasString(key), key).toBe(true);
        expect(translate('en', key)).not.toBe(translate('en', 'no.such'));
        expect(translate('es', key)).toBeTruthy();
      }
    }
  });

  it('has every loading tip', () => {
    for (let i = 1; i <= TIP_COUNT; i++) expect(hasString(`tip.${i}`), `tip.${i}`).toBe(true);
    expect(TIP_COUNT).toBeGreaterThanOrEqual(12);
  });

  it('defines every literal key the UI and the scenes ask for', () => {
    const files: string[] = [];
    for (const dir of ['src/ui', 'src/scenes']) {
      for (const f of readdirSync(dir)) if (f.endsWith('.ts')) files.push(join(dir, f));
    }
    const missing: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/\bt\(\s*'([a-z][\w.-]*)'/g)) if (!hasString(m[1]!)) missing.push(`${f}: ${m[1]}`);
    }
    expect(missing).toEqual([]);
  });

  it('uses the exact difficulty lines and the ending reply', () => {
    expect(translate('en', 'menu.dad.desc')).toBe('The machine is faster. The sock is behind the radiator.');
    expect(translate('en', 'menu.dadSticker')).toBe('Dad has not won.');
    expect(translate('en', 'menu.dadSticker.won')).toBe('Dad won once. Nobody believes him.');
    expect(translate('en', 'win.endingReply')).toMatch(/No dependencies\.$/);
    expect(translate('en', 'title.tooLate')).toBe('Too late. The kids already pressed yes.');
  });
});

describe('text helpers', () => {
  const mono = (s: string) => s.length * 10; // 10 px per character

  it('wraps on word boundaries within the width', () => {
    const lines = wrapText('the quick brown fox jumps over the lazy dog', 100, mono);
    expect(lines).toEqual(['the quick', 'brown fox', 'jumps over', 'the lazy', 'dog']);
    for (const l of lines) expect(mono(l)).toBeLessThanOrEqual(100);
  });

  it('keeps explicit newlines and empty lines', () => {
    expect(wrapText('one\n\ntwo', 100, mono)).toEqual(['one', '', 'two']);
  });

  it('hard-splits a word wider than the line', () => {
    expect(wrapText('abcdefghijkl', 50, mono)).toEqual(['abcde', 'fghij', 'kl']);
  });

  it('formats times and scores', () => {
    expect(formatTime(65.34)).toBe('1:05.3');
    expect(formatTime(0)).toBe('0:00.0');
    expect(formatTime(null)).toBe('—');
    expect(formatTime(Number.NaN)).toBe('—');
    expect(formatScore(1234567)).toBe('1 234 567');
    expect(formatScore(-5)).toBe('0');
  });
});

describe('layout helpers', () => {
  it('centres a row', () => {
    expect(layoutRow(3, 100, 20, 0, 400)).toEqual([30, 150, 270]);
  });

  it('lays out a centred grid, last row centred too', () => {
    const cells = layoutGrid(5, 3, 100, 50, 10, { x: 0, y: 0, w: 400, h: 200 });
    expect(cells).toHaveLength(5);
    expect(cells[0]).toEqual({ x: 40, y: 45, w: 100, h: 50 });
    expect(cells[3]!.y).toBe(105);
    expect(cells[3]!.x).toBe(95);
  });

  it('navigates spatially between cards and buttons', () => {
    const items: Focusable[] = [
      { id: 'a', kind: 'card', rect: { x: 0, y: 0, w: 100, h: 100 } },
      { id: 'b', kind: 'card', rect: { x: 150, y: 0, w: 100, h: 100 } },
      { id: 'c', kind: 'card', rect: { x: 300, y: 0, w: 100, h: 100 } },
      { id: 'd', kind: 'button', rect: { x: 140, y: 200, w: 120, h: 40 } },
    ];
    expect(nextInDirection(items, 0, 'right')).toBe(1);
    expect(nextInDirection(items, 1, 'down')).toBe(3);
    expect(nextInDirection(items, 3, 'up')).toBe(1);
    expect(nextInDirection(items, 2, 'right')).toBe(2); // nothing further right
    expect(nextInDirection(items, 0, 'up')).toBe(0);
  });

  it('shades colours', () => {
    expect(shade('#808080', 0)).toBe('#808080');
    expect(shade('#ffffff', -0.5)).toBe('#808080');
  });
});

// ── widgets with a fake Services (no canvas needed for their logic)

function fakeServices(): Services & { sounds: string[] } {
  const sounds: string[] = [];
  const settings = { lang: 'en' as const, master: 1, music: 0.7, sfx: 0.9, reducedMotion: false, highContrast: false, lastDifficulty: 'normal' as const };
  return {
    sounds,
    audio: {
      sfx: (id: string) => sounds.push(id), duck: () => {}, playMusic: () => {}, unlock: async () => {}, unlocked: true,
      stopMusic: () => {}, setTension: () => {}, loop: () => ({ setVolume() {}, setRate() {}, stop() {} }), scream: () => {},
      setVolumes: () => {}, suspend: () => {}, resume: () => {}, events: [],
    },
    settings,
    saveSettings: (n) => Object.assign(settings, n),
    progress: { best: { easy: null, normal: null, dad: null }, unlocked: { easy: 0, normal: 0, dad: 0 }, achievements: [], dadWins: 0, runs: 0 },
    saveProgress: () => {},
    t: (k, v) => translate(settings.lang, k, v),
    goto: () => {},
    now: () => 0,
    debug: true,
    unlock: () => {},
    touch: { enabled: false, stick: null, dashDown: false, dashCenter: { x: 0, y: 0 }, dashRadius: 1, pauseCenter: { x: 0, y: 0 }, pauseRadius: 1 },
    bridge: {},
  } as Services & { sounds: string[] };
}

const step = (p: PermissionPrompt, frames: number, input: Partial<InputFrame> = {}) => {
  let r = p.update(1 / 60, { ...emptyInput(), ...input });
  for (let i = 1; i < frames; i++) r = p.update(1 / 60, emptyInput());
  return r;
};

describe('PermissionPrompt', () => {
  const spec = (over: Partial<PermissionPromptSpec> = {}): PermissionPromptSpec => ({ action: 'Edit sock.ts', preview: ['+ a'], mode: 'answer', ...over });

  it('builds the header from the action', () => {
    const s = fakeServices();
    expect(promptHeader('Edit src/game/pizza.ts — add pizza to the game', s.t)).toEqual({ header: 'Claude wants to edit src/game/pizza.ts', sub: 'add pizza to the game' });
    expect(promptHeader('Run npm install socks?', s.t).header).toBe('Claude wants to run npm install socks');
    expect(promptHeader('Allow washer.ts to go faster?', s.t).header).toBe('Allow washer.ts to go faster?');
  });

  it('waits for an answer, plays the prompt sound once, answers yes and no', () => {
    const s = fakeServices();
    const p = new PermissionPrompt(spec(), s);
    expect(step(p, 30)).toBe('pending');
    expect(s.sounds.filter((x) => x === 'prompt')).toHaveLength(1);
    expect(p.update(1 / 60, { ...emptyInput(), yesPressed: true, confirmPressed: true })).toBe('yes');
    expect(s.sounds).toContain('promptYes');
    expect(p.update(1 / 60, emptyInput())).toBe('yes'); // stays answered
    const q = new PermissionPrompt(spec(), s);
    expect(q.update(1 / 60, { ...emptyInput(), noPressed: true })).toBe('no');
    expect(s.sounds).toContain('promptNo');
  });

  it('ignores moving and dashing (the sock keeps playing); Y always means option 1, N option 3', () => {
    const s = fakeServices();
    const p = new PermissionPrompt(spec(), s);
    const play = { ...emptyInput(), downPressed: true, upPressed: true, dash: true, dashPressed: true, confirmPressed: true, move: { x: 0, y: 1 } };
    expect(p.update(1 / 60, play)).toBe('pending');
    expect(p.update(1 / 60, { ...play, upPressed: false })).toBe('pending');
    expect(p.selected).toBe(0);
    expect(p.update(1 / 60, { ...emptyInput(), yesPressed: true })).toBe('yes');
    expect(p.selected).toBe(0);
    expect(p.dontAskAgain).toBe(false);
    const q = new PermissionPrompt(spec(), s);
    q.update(1 / 60, { ...emptyInput(), downPressed: true });
    q.update(1 / 60, { ...emptyInput(), downPressed: true });
    // Y with the cursor where "No" would have been still says Yes
    expect(q.update(1 / 60, { ...emptyInput(), yesPressed: true })).toBe('yes');
    const r = new PermissionPrompt(spec(), s);
    expect(r.update(1 / 60, { ...emptyInput(), noPressed: true })).toBe('no');
  });

  it('times out with a timeout', () => {
    const p = new PermissionPrompt(spec({ timeout: 1 }), fakeServices());
    expect(step(p, 50)).toBe('pending');
    expect(step(p, 20)).toBe('timeout');
  });

  it("presses No for you in 'dad-says-no' after about two seconds, ignoring the player", () => {
    const s = fakeServices();
    const p = new PermissionPrompt(spec({ mode: 'dad-says-no' }), s);
    expect(p.update(1 / 60, { ...emptyInput(), yesPressed: true, confirmPressed: true })).toBe('pending');
    expect(step(p, 100)).toBe('pending');
    expect(p.selected).toBe(2);
    expect(s.sounds).toContain('promptNo');
    expect(step(p, 30)).toBe('no');
  });
});

describe('Terminal and Toasts', () => {
  it('types a prompt with one typing sound per non-space character, then shows the plan', () => {
    const s = fakeServices();
    const term = new Terminal(s).type('ab c').think(0.5, ['Thinking…'], 'Thought for 1s').box('Plan').item('One HTML file').strike(0, 'a few files');
    for (let i = 0; i < 600 && !term.idle; i++) term.update(1 / 60);
    expect(term.idle).toBe(true);
    expect(s.sounds.filter((x) => x === 'typing').length).toBe(3 + 'afewfiles'.length);
    const box = term.lines.find((l) => l.kind === 'box');
    expect(box && box.kind === 'box' && box.items[0]!.strike).toBe(1);
    const spinner = term.lines.find((l) => l.kind === 'spinner');
    expect(spinner && spinner.kind === 'spinner' && spinner.done).toBe(true);
  });

  it('finish() completes a script silently', () => {
    const s = fakeServices();
    const term = new Terminal(s).type('hello world').say('reply').ask('Approve plan? (y/n)');
    term.finish();
    expect(term.idle).toBe(true);
    expect(s.sounds).toEqual([]);
    expect(term.lines.map((l) => l.kind)).toEqual(['input', 'out', 'ask']);
  });

  it('re-renders a script built from functions in the new language, keeping its progress', () => {
    const s = fakeServices();
    const term = new Terminal(s)
      .type(() => s.t('title.brief'))
      .say(() => s.t('title.reply'))
      .box(() => s.t('title.planTitle'))
      .item(() => s.t('title.plan1'))
      .strike(0, () => s.t('title.plan1b'))
      .ask(() => s.t('title.approve'));
    // run until the reply is streaming
    for (let i = 0; i < 2000 && !term.lines.some((l) => l.kind === 'out' && l.shown > 0); i++) term.update(1 / 60);
    const input = term.lines.find((l) => l.kind === 'input')!;
    expect(input.kind === 'input' && input.shown).toBe(translate('en', 'title.brief').length);
    toggleLang(s);
    term.update(0);
    expect(input.kind === 'input' && input.text).toBe(translate('es', 'title.brief'));
    // the typed line stays fully typed in the new language
    expect(input.kind === 'input' && input.shown).toBe(translate('es', 'title.brief').length);
    term.finish();
    const box = term.lines.find((l) => l.kind === 'box')!;
    expect(box.kind === 'box' && box.title).toBe(translate('es', 'title.planTitle'));
    toggleLang(s);
    term.update(0);
    expect(box.kind === 'box' && box.items[0]!.text).toBe(translate('en', 'title.plan1'));
    expect(box.kind === 'box' && box.items[0]!.repl).toBe(translate('en', 'title.plan1b'));
    expect(box.kind === 'box' && box.items[0]!.replShown).toBe(translate('en', 'title.plan1b').length);
    const ask = term.lines.find((l) => l.kind === 'ask')!;
    expect(ask.kind === 'ask' && ask.text).toBe(translate('en', 'title.approve'));
  });

  it('resolves a prompt spec given as a function at every use (language switch mid-prompt)', () => {
    const s = fakeServices();
    const p = new PermissionPrompt(() => ({ action: s.t('pause.restart'), preview: [s.t('pause.quit')], mode: 'answer' }), s);
    expect(p.spec.action).toBe('Restart room');
    toggleLang(s);
    expect(p.spec.action).toBe('Repetir el cuarto');
    expect(p.spec.preview).toEqual(['Salir al menú']);
  });

  it('queues toasts, three at a time, and expires them', () => {
    const s = fakeServices();
    const t = new Toasts();
    t.achievement('no-pizza', s);
    t.push('one');
    t.push('two');
    t.push('three');
    t.update(0.01);
    expect(t.count).toBe(4);
    for (let i = 0; i < 600; i++) t.update(1 / 60);
    expect(t.count).toBe(0);
  });

  it('rolls the score up and snaps down', () => {
    let shown = 0;
    for (let i = 0; i < 30; i++) shown = rollScore(shown, 1000, 1 / 60);
    expect(shown).toBeGreaterThan(300);
    expect(shown).toBeLessThanOrEqual(1000);
    for (let i = 0; i < 300; i++) shown = rollScore(shown, 1000, 1 / 60);
    expect(shown).toBe(1000);
    expect(rollScore(1000, 0, 1 / 60)).toBe(0);
  });
});

describe('phone: tap targets, sliders, language', () => {
  it('grows small rects to a finger-sized hit area around the same centre', () => {
    const r = hitRect({ x: 100, y: 100, w: 40, h: 20 });
    expect(r.w).toBe(MIN_TAP);
    expect(r.h).toBe(MIN_TAP);
    expect(r.x + r.w / 2).toBe(120);
    expect(r.y + r.h / 2).toBe(110);
    expect(hitRect({ x: 0, y: 0, w: 300, h: 120 })).toEqual({ x: 0, y: 0, w: 300, h: 120 });
  });

  it('hit-tests to the nearest centre where grown targets overlap, and skips disabled ones', () => {
    const items = [{ rect: { x: 0, y: 0, w: 40, h: 40 } }, { rect: { x: 50, y: 0, w: 40, h: 40 } }];
    expect(hitTest(items, { x: 30, y: 20 })).toBe(0);
    expect(hitTest(items, { x: 60, y: 20 })).toBe(1);
    expect(hitTest(items, { x: 500, y: 500 })).toBe(-1);
    expect(hitTest([{ rect: items[0]!.rect, disabled: true }], { x: 20, y: 20 })).toBe(-1);
  });

  it('maps a finger position on a slider to a 5 % step, clamped', () => {
    const r = { x: 0, y: 0, w: 800, h: 84 };
    const tr = sliderTrack(r);
    expect(sliderValueAt(r, tr.x - 50)).toBe(0);
    expect(sliderValueAt(r, tr.x + tr.w + 50)).toBe(1);
    expect(sliderValueAt(r, tr.x + tr.w * 0.5)).toBe(0.5);
    expect(sliderValueAt(r, tr.x + tr.w * 0.33)).toBe(0.35);
  });

  it('toggles the language, saves it and clicks; L with no presses changes nothing', () => {
    const s = fakeServices();
    toggleLang(s);
    expect(s.settings.lang).toBe('es');
    expect(s.sounds).toContain('uiSelect');
    expect(s.t('menu.dadSticker')).toBe('Papá no ha ganado.');
    toggleLang(s);
    expect(s.settings.lang).toBe('en');
    expect(langShortcut(s)).toBe(false);
    expect(s.settings.lang).toBe('en');
  });

  it('gives touch players three side-by-side answers, each finger-sized', () => {
    const s = fakeServices();
    s.touch.enabled = true;
    const p = new PermissionPrompt({ action: 'Edit sock.ts', preview: ['+ a'], mode: 'answer' }, s);
    const ctx = fakeCtx();
    p.render(ctx);
    const r = p.targets;
    expect(r).toHaveLength(3);
    for (const x of r) expect(Math.min(x.w, x.h)).toBeGreaterThanOrEqual(84);
    expect(r[0]!.y).toBe(r[2]!.y);
    // a tap on the third button answers No
    expect(step(p, 1, { tap: { x: r[2]!.x + 10, y: r[2]!.y + 10 }, anyPressed: true, device: 'touch' })).toBe('no');
  });
});

describe('Paisa Spanish', () => {
  it('stays kid-friendly: none of the vulgar Medellín words', () => {
    const bad = /\b(chimba|marica|gonorrea|hijueputa|malparid)/i;
    for (const [key, v] of Object.entries(STRINGS)) expect(bad.test(v.es), key).toBe(false);
  });

  it('avoids Colombian slang that reads wrong ("mota") and keeps "¡Ave María!" to one spot', () => {
    const all = [...Object.values(STRINGS), ...Object.values(GAME_STRINGS)].map((v) => v.es);
    expect(all.filter((x) => /\bmotas?\b/i.test(x))).toEqual([]);
    expect(all.filter((x) => /ave maría/i.test(x))).toHaveLength(1);
    expect(GAME_STRINGS['game.prompt.dryer.preview1'].es).toBe("+ import { pelusa } from 'bolsillos';");
  });

  it('names rooms the same way in the level and in the achievement', () => {
    const laundry = LEVELS.find((l) => l.id === 'laundry')!;
    expect(laundry.name.es).toBe('La zona de ropas');
    expect(translate('es', 'ach.first-pair.desc')).toContain(laundry.name.es.replace(/^La /, 'la '));
  });

  it('matches the prompt header pattern for run commands in both languages', () => {
    for (const lang of ['en', 'es'] as const) {
      const action = GAME_STRINGS['game.prompt.npm.action'][lang];
      const header = promptHeader(action, (k, v) => translate(lang, k, v)).header;
      expect(header).toBe(translate(lang, 'prompt.run', { cmd: 'npm install socks' }));
    }
  });

  it('speaks with voseo where it addresses the player', () => {
    expect(translate('es', 'boot.tap')).toBe("Tocá pa' empezar");
    expect(translate('es', 'menu.normal.desc')).toBe('Como lo quiso la directora.');
    expect(translate('es', 'title.approve')).toMatch(/Aprobás/);
  });
});

/** Enough of a 2D context for layout code: draws nothing, measures 10 px per character. */
function fakeCtx(): CanvasRenderingContext2D {
  const grad = { addColorStop() {} };
  return new Proxy({} as Record<string, unknown>, {
    get(target, prop) {
      if (prop in target) return target[prop as string];
      if (prop === 'measureText') return (t: string) => ({ width: t.length * 10 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => grad;
      if (prop === 'canvas') return { width: 1280, height: 720 };
      return () => {};
    },
    set(target, prop, value) {
      target[prop as string] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}
