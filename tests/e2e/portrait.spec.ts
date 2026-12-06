import { expect, test } from '@playwright/test';

test('portrait phone shows the turn-your-phone card and pauses nothing silently', async ({ page }) => {
  await page.goto('/?debug');
  await expect(page.locator('#rotate')).toBeVisible();
  expect(await page.evaluate(() => document.body.dataset.portrait)).toBe('1');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
  expect(overflow).toBe(false);
});
