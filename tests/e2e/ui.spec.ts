import { existsSync } from 'node:fs';
import { devices, expect, test, webkit, type Page } from '@playwright/test';

type Hooks = { scene(): string; state(): Record<string, unknown> | null };

const scene = (page: Page) => page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.scene());
const state = (page: Page) => page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.state());
const waitScene = (page: Page, id: string, timeout = 10_000) =>
  page.waitForFunction((s) => (window as unknown as { __END__?: Hooks }).__END__?.scene() === s, id, { timeout });
const press = async (page: Page, ...keys: string[]) => {
  for (const k of keys) {
    await page.keyboard.press(k);
    await page.waitForTimeout(80);
  }
};
const settingsLang = (page: Page) =>
  page.evaluate(() => (JSON.parse(localStorage.getItem('end.settings.v1') ?? '{}') as { lang?: string }).lang);

function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

type Target = { id: string; x: number; y: number; w: number; h: number };
const targets = async (page: Page) => ((await state(page))?.targets ?? []) as Target[];

/** Tap the centre of a tap target the scene reports through the debug bridge. */
async function tapTarget(page: Page, id: string): Promise<void> {
  const t = (await targets(page)).find((x) => x.id === id);
  expect(t, `target ${id}`).toBeTruthy();
  await tapDesign(page, t!.x + t!.w / 2, t!.y + t!.h / 2);
}

/** Every tap target must be at least 44 CSS px on this screen (Apple's minimum). */
async function expectFingerSized(page: Page): Promise<void> {
  const box = (await page.locator('#game').boundingBox())!;
  const k = box.width / 1280;
  for (const t of await targets(page)) {
    expect(Math.min(t.w, t.h) * k, `${t.id} is ${Math.round(t.w * k)}×${Math.round(t.h * k)} CSS px`).toBeGreaterThanOrEqual(44);
  }
}

/** Tap a point given in design pixels (1280×720), wherever the letterboxed canvas sits. */
async function tapDesign(page: Page, x: number, y: number): Promise<void> {
  const box = (await page.locator('#game').boundingBox())!;
  await page.touchscreen.tap(box.x + (x / 1280) * box.width, box.y + (y / 720) * box.height);
}

test('keyboard: boot → plan-mode title → approve → menu → settings in Spanish → Dad starts the game', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'keyboard flow runs on desktop');
  test.setTimeout(90_000);
  const errors = trackErrors(page);
  await page.goto('/?debug');
  await page.waitForFunction(() => (window as unknown as { __END__?: unknown }).__END__ !== undefined);
  expect(await scene(page)).toBe('boot');
  await page.waitForTimeout(500);
  await page.keyboard.press('Enter');
  await waitScene(page, 'title');
  // the first view plays the whole plan-mode intro, then asks
  await page.waitForFunction(() => (window as unknown as { __END__: Hooks }).__END__.state()?.phase === 'approve', null, { timeout: 45_000 });
  expect(await page.evaluate(() => localStorage.getItem('end.seenIntro'))).toBe('1');
  await page.keyboard.press('y');
  await waitScene(page, 'menu');
  await page.waitForTimeout(500);
  expect((await state(page))?.focus).toBe('normal');
  // Normal card → Achievements button → Settings button
  await press(page, 'ArrowDown', 'ArrowLeft');
  expect((await state(page))?.focus).toBe('settings');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(400);
  expect((await state(page))?.panel).toBe('settings');
  const before = await page.locator('#game').screenshot();
  await page.keyboard.press('ArrowRight'); // Language: English → Español
  await page.waitForTimeout(300);
  expect(await settingsLang(page)).toBe('es');
  const after = await page.locator('#game').screenshot();
  expect(after.equals(before)).toBe(false);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  expect((await state(page))?.panel).toBeNull();
  // Settings → Easy card → Normal → Dad
  await press(page, 'ArrowUp', 'ArrowRight', 'ArrowRight');
  expect((await state(page))?.focus).toBe('dad');
  await page.keyboard.press('Enter');
  await waitScene(page, 'game');
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('end.settings.v1') ?? '{}') as { lastDifficulty?: string }).lastDifficulty)).toBe('dad');
  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test('touch: tap to start, tap to skip the seen intro, settings to Spanish, tap Dad', async ({ page }, info) => {
  test.skip(info.project.name !== 'phone', 'tap flow runs on the phone project');
  const errors = trackErrors(page);
  await page.addInitScript(() => localStorage.setItem('end.seenIntro', '1'));
  await page.goto('/?debug');
  await page.waitForFunction(() => (window as unknown as { __END__?: unknown }).__END__ !== undefined);
  await page.waitForTimeout(600);
  await tapDesign(page, 640, 390);
  await waitScene(page, 'title');
  await page.waitForTimeout(600);
  await tapDesign(page, 640, 360);
  await waitScene(page, 'menu');
  await page.waitForTimeout(600);
  await tapTarget(page, 'settings');
  await page.waitForTimeout(400);
  expect((await state(page))?.panel).toBe('settings');
  const lang = (await targets(page)).find((x) => x.id === 'lang')!;
  await tapDesign(page, lang.x + lang.w - 90, lang.y + lang.h / 2); // "Español", the right-hand choice
  await page.waitForTimeout(300);
  expect(await settingsLang(page)).toBe('es');
  await tapTarget(page, 'back'); // Volver, in the header
  await page.waitForTimeout(400);
  expect((await state(page))?.panel).toBeNull();
  await tapTarget(page, 'dad');
  await waitScene(page, 'game');
  expect(errors).toEqual([]);
});

test('win → results → ending → credits → menu, with a result', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one project is enough');
  const errors = trackErrors(page);
  await page.goto('/?debug');
  await page.waitForFunction(() => (window as unknown as { __END__?: unknown }).__END__ !== undefined);
  await page.evaluate(() => (window as unknown as { __END__: { goto(s: string, p: unknown): void } }).__END__.goto('win', {
    result: { difficulty: 'dad', time: 400, score: 5000, takesUsed: 2, itemsFound: 30, itemsTotal: 40, promptsAnswered: 4, completed: true, fullRun: true, newRecord: true },
  }));
  await page.waitForTimeout(1300);
  await page.keyboard.press('Enter'); // skip the cinematic
  await page.waitForFunction(() => (window as unknown as { __END__: Hooks }).__END__.state()?.phase === 'results');
  expect((await state(page))?.newRecord).toBe(true);
  // the win scene only displays: saving the best time is the game scene's job (progressAfterRun)
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('end.progress.v1') ?? '{}') as { best?: { dad?: number | null } }).best?.dad ?? null)).toBeNull();
  await page.waitForTimeout(600);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => (window as unknown as { __END__: Hooks }).__END__.state()?.phase === 'ending');
  await page.waitForTimeout(800);
  await page.keyboard.press('Enter'); // finish typing
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter'); // roll the credits
  await waitScene(page, 'credits');
  await page.waitForTimeout(1000);
  await page.keyboard.press('Space');
  await waitScene(page, 'menu');
  expect(errors).toEqual([]);
});

test.describe('iPhone landscape (WebKit, iPhone 16 Pro)', () => {
  test('EN | ES pill, the L key, finger-sized targets, Back on every sub-screen, a slider dragged by touch', async ({ baseURL }, info) => {
    test.skip(info.project.name !== 'desktop', 'runs once, in its own WebKit iPhone context');
    test.skip(!existsSync(webkit.executablePath()), 'WebKit is not installed (npx playwright install webkit)');
    test.setTimeout(90_000);
    const browser = await webkit.launch();
    try {
      const ctx = await browser.newContext({ ...devices['iPhone 16 Pro landscape'], baseURL, locale: 'en-US' });
      await ctx.addInitScript(() => localStorage.setItem('end.seenIntro', '1'));
      const page = await ctx.newPage();
      const errors = trackErrors(page);
      await page.goto('/?debug');
      await page.waitForFunction(() => (window as unknown as { __END__?: unknown }).__END__ !== undefined);
      await page.waitForTimeout(1000);
      expect(await scene(page)).toBe('boot');
      await expectFingerSized(page);
      // the pill switches the language at once and does not start the game
      const en = await page.locator('#game').screenshot();
      await tapTarget(page, 'lang');
      await page.waitForTimeout(300);
      expect(await settingsLang(page)).toBe('es');
      expect(await scene(page)).toBe('boot');
      expect((await page.locator('#game').screenshot()).equals(en)).toBe(false);
      await tapDesign(page, 640, 390);
      await waitScene(page, 'title');
      await page.waitForTimeout(700);
      await expectFingerSized(page);
      await tapTarget(page, 'lang'); // back to English, still on the title
      await page.waitForTimeout(300);
      expect(await settingsLang(page)).toBe('en');
      expect(await scene(page)).toBe('title');
      await tapDesign(page, 640, 300);
      await waitScene(page, 'menu');
      await page.waitForTimeout(700);
      await expectFingerSized(page);
      // L anywhere: the rendered language changes and is saved
      const before = await page.locator('#game').screenshot();
      await page.keyboard.press('l');
      await page.waitForTimeout(300);
      expect(await settingsLang(page)).toBe('es');
      expect((await state(page))?.lang).toBe('es');
      expect((await page.locator('#game').screenshot()).equals(before)).toBe(false);
      await tapTarget(page, 'lang');
      await page.waitForTimeout(300);
      expect(await settingsLang(page)).toBe('en');
      // every sub-screen: finger-sized targets and a Back button
      for (const panel of ['settings', 'achievements'] as const) {
        await tapTarget(page, panel);
        await page.waitForTimeout(500);
        expect((await state(page))?.panel).toBe(panel);
        await expectFingerSized(page);
        expect((await targets(page)).some((x) => x.id === 'back')).toBe(true);
        if (panel === 'settings') {
          // drag the music slider to the far left by touch-style pointer drag
          const m = (await targets(page)).find((x) => x.id === 'music')!;
          const box = (await page.locator('#game').boundingBox())!;
          const k = box.width / 1280, y = box.y + (m.y + m.h / 2) * k;
          await page.mouse.move(box.x + (m.x + m.w - 160) * k, y);
          await page.mouse.down();
          await page.waitForTimeout(80);
          for (let i = 1; i <= 8; i++) {
            await page.mouse.move(box.x + (m.x + m.w - 160 - i * 60) * k, y);
            await page.waitForTimeout(40); // a frame per move, like a real finger
          }
          await page.mouse.up();
          await page.waitForTimeout(200);
          const music = await page.evaluate(() => (JSON.parse(localStorage.getItem('end.settings.v1') ?? '{}') as { music?: number }).music);
          expect(music).toBeLessThan(0.2);
        }
        await tapTarget(page, 'back');
        await page.waitForTimeout(400);
        expect((await state(page))?.panel).toBeNull();
      }
      expect(errors).toEqual([]);
    } finally {
      await browser.close();
    }
  });
});
