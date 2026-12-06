import { expect, test, type Page } from '@playwright/test';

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
  await tapDesign(page, 364, 577); // Settings
  await page.waitForTimeout(400);
  expect((await state(page))?.panel).toBe('settings');
  await tapDesign(page, 865, 190); // "Español"
  await page.waitForTimeout(300);
  expect(await settingsLang(page)).toBe('es');
  await tapDesign(page, 640, 612); // Volver
  await page.waitForTimeout(400);
  expect((await state(page))?.panel).toBeNull();
  await tapDesign(page, 1001, 350); // the Dad card
  await waitScene(page, 'game');
  expect(errors).toEqual([]);
});

test('win → results → ending → credits → menu, with a result', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one project is enough');
  const errors = trackErrors(page);
  await page.goto('/?debug');
  await page.waitForFunction(() => (window as unknown as { __END__?: unknown }).__END__ !== undefined);
  await page.evaluate(() => (window as unknown as { __END__: { goto(s: string, p: unknown): void } }).__END__.goto('win', {
    result: { difficulty: 'dad', time: 400, score: 5000, takesUsed: 2, itemsFound: 30, itemsTotal: 40, promptsAnswered: 4, completed: true },
  }));
  await page.waitForTimeout(1300);
  await page.keyboard.press('Enter'); // skip the cinematic
  await page.waitForFunction(() => (window as unknown as { __END__: Hooks }).__END__.state()?.phase === 'results');
  expect((await state(page))?.newRecord).toBe(true);
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('end.progress.v1') ?? '{}') as { best?: { dad?: number } }).best?.dad)).toBe(400);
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
