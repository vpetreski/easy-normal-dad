import { expect, test } from '@playwright/test';

test('boots, reaches the menu and starts a game without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto('/?debug');
  await expect(page.locator('#game')).toBeVisible();
  await page.waitForFunction(() => (window as unknown as { __END__?: unknown }).__END__ !== undefined);
  const scene = () => page.evaluate(() => (window as unknown as { __END__: { scene(): string } }).__END__.scene());
  await page.evaluate(() => (window as unknown as { __END__: { goto(s: string, p?: unknown): void } }).__END__.goto('game', { difficulty: 'normal', levelIndex: 0 }));
  expect(await scene()).toBe('game');
  await page.waitForTimeout(500);
  expect(errors).toEqual([]);
});

test('the loading line speaks the saved language', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one project is enough');
  await page.addInitScript(() => localStorage.setItem('end.settings.v1', JSON.stringify({ lang: 'es' })));
  // hold the fonts so boot waits (bounded at 2.5 s) with the loading line on screen
  await page.route('**/*.woff2', () => { /* never answered */ });
  await page.goto('/?debug', { waitUntil: 'domcontentloaded' });
  await expect(page.locator('#loading')).toHaveText('cargando la ropa sucia…');
});
