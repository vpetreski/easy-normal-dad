import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

interface GameState {
  scene: string;
  phase: string;
  levelIndex: number;
  take: number;
  sock: { tx: number; ty: number; x: number; y: number };
  machines: { kind: string; state: string }[];
  items: { kind: string; taken: boolean }[];
}

type Hooks = {
  scene(): string;
  state(): GameState | null;
  goto(s: string, p?: unknown): void;
  teleport(x: number, y: number): void;
  win(): void;
  caught(): void;
};

const hooks = (page: Page) => page.waitForFunction(() => (window as unknown as { __END__?: unknown }).__END__ !== undefined);

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  return errors;
}

test('every room loads, teleport moves the sock, and win() walks the run to the win scene', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?debug');
  await hooks(page);
  for (let i = 0; i < 5; i++) {
    await page.evaluate((lv) => (window as unknown as { __END__: Hooks }).__END__.goto('game', { difficulty: 'normal', levelIndex: lv }), i);
    const st = await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.state());
    expect(st?.scene).toBe('game');
    expect(st?.levelIndex).toBe(i);
    expect(st?.machines.length).toBeGreaterThan(0);
  }
  // teleport
  await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.goto('game', { difficulty: 'normal', levelIndex: 0 }));
  await page.waitForFunction(() => (window as unknown as { __END__: Hooks }).__END__.state()?.phase === 'play');
  await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.teleport(5, 9));
  const tp = await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.state());
  expect(tp?.sock.tx).toBe(5);
  expect(tp?.sock.ty).toBe(9);
  // caught -> the clapper flow -> take 2
  await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.caught());
  await page.waitForFunction(() => (window as unknown as { __END__: Hooks }).__END__.state()?.take === 2, undefined, { timeout: 10_000 });
  // win through all five rooms
  for (let i = 0; i < 5; i++) {
    await page.waitForFunction((lv) => {
      const s = (window as unknown as { __END__: Hooks }).__END__.state();
      return s?.levelIndex === lv;
    }, i, { timeout: 15_000 });
    await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.win());
  }
  await page.waitForFunction(() => (window as unknown as { __END__: Hooks }).__END__.scene() === 'win', undefined, { timeout: 15_000 });
  // a full run: the game scene saved the best time and handed "new record" to the win scene
  const win = (await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.state())) as unknown as { newRecord: boolean; result: { fullRun?: boolean } };
  expect(win.result.fullRun).toBe(true);
  expect(win.newRecord).toBe(true);
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('end.progress.v1') ?? '{}') as { best?: { normal?: number | null } }).best?.normal ?? null)).not.toBeNull();
  expect(errors).toEqual([]);
});

test('a run started from a later room sets no best time and shows no record', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?debug');
  await hooks(page);
  await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.goto('game', { difficulty: 'easy', levelIndex: 3 }));
  for (const lv of [3, 4]) {
    await page.waitForFunction((l) => (window as unknown as { __END__: Hooks }).__END__.state()?.phase === 'play'
      && (window as unknown as { __END__: Hooks }).__END__.state()?.levelIndex === l, lv, { timeout: 15_000 });
    await page.waitForTimeout(200);
    await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.win());
  }
  await page.waitForFunction(() => (window as unknown as { __END__: Hooks }).__END__.scene() === 'win', undefined, { timeout: 15_000 });
  const win = (await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.state())) as unknown as { newRecord: boolean; result: { fullRun?: boolean; completed: boolean } };
  expect(win.result.completed).toBe(true);
  expect(win.result.fullRun).toBe(false);
  expect(win.newRecord).toBe(false);
  expect(await page.evaluate(() => (JSON.parse(localStorage.getItem('end.progress.v1') ?? '{}') as { best?: { easy?: number | null } }).best?.easy ?? null)).toBeNull();
  expect(errors).toEqual([]);
});

test('the autopilot clears room 1 on its own', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?debug&autopilot=1');
  await hooks(page);
  await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.goto('game', { difficulty: 'easy', levelIndex: 0 }));
  await page.waitForFunction(() => {
    const s = (window as unknown as { __END__: Hooks }).__END__.state();
    return s !== null && (s.levelIndex === 1 || s.phase === 'clear');
  }, undefined, { timeout: 45_000 });
  expect(errors).toEqual([]);
});

test('turning the phone to portrait (or hiding the tab) opens the pause menu', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?debug');
  await hooks(page);
  await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.goto('game', { difficulty: 'normal', levelIndex: 1 }));
  await page.waitForFunction(() => (window as unknown as { __END__: Hooks }).__END__.state()?.phase === 'play', undefined, { timeout: 10_000 });
  await page.evaluate(() => { document.body.dataset.portrait = '1'; });
  await page.waitForFunction(() => (window as unknown as { __END__: { state(): { paused: boolean } | null } }).__END__.state()?.paused === true, undefined, { timeout: 5_000 });
  await page.evaluate(() => { document.body.dataset.portrait = '0'; });
  expect(errors).toEqual([]);
});

test('a browser shortcut is left alone and does not leave the sock walking', async ({ page }, info) => {
  test.skip(info.project.name !== 'desktop', 'one keyboard is enough');
  await page.goto('/?debug');
  await hooks(page);
  await page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.goto('game', { difficulty: 'easy', levelIndex: 0 }));
  await page.waitForFunction(() => (window as unknown as { __END__: Hooks }).__END__.state()?.phase === 'play');
  const x = () => page.evaluate(() => (window as unknown as { __END__: Hooks }).__END__.state()!.sock.x);
  await page.evaluate(() => addEventListener('keydown', (e) => {
    if (e.code === 'KeyD') document.body.dataset.prevented = String(e.defaultPrevented);
  }));

  // macOS: Cmd+D sends no keyup for D
  const start = await x();
  await page.keyboard.down('Meta');
  await page.keyboard.down('d');
  await page.keyboard.up('Meta');
  await page.waitForTimeout(400);
  expect(await x()).toBe(start);
  expect(await page.evaluate(() => document.body.dataset.prevented)).toBe('false');

  // the key still moves the sock on its own, and pressing Cmd while it is held lets go of it
  await page.keyboard.up('d');
  await page.keyboard.down('d');
  await page.waitForTimeout(300);
  expect(await x()).toBeGreaterThan(start);
  await page.keyboard.down('Meta');
  await page.waitForTimeout(500); // the sock slides to a stop
  const stopped = await x();
  await page.waitForTimeout(300);
  expect(await x()).toBe(stopped);
});
