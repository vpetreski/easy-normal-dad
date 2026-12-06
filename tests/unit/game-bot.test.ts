// Proof that the rooms are beatable: a scripted bot (src/game/bot.ts) plays each room headlessly.
import { describe, expect, it } from 'vitest';
import type { Difficulty } from '../../src/contracts';
import { STEP } from '../../src/contracts';
import { Bot } from '../../src/game/bot';
import type { BotMode } from '../../src/game/bot';
import { Run } from '../../src/game/run';
import { LEVELS } from '../../src/levels';

/** Play one room (all its takes) and report whether it was cleared and in how much play time. */
function playRoom(levelIndex: number, difficulty: Difficulty, seed: number, maxSeconds = 400): { cleared: boolean; time: number; take: number } {
  const run = new Run({ levels: LEVELS, difficulty, levelIndex, seed });
  const bot = new Bot('normal');
  for (let i = 0; i < maxSeconds / STEP && !run.rooms.length && run.phase !== 'done'; i++) run.step(STEP, bot.frame(run));
  return { cleared: run.rooms.length > 0, time: run.roomTime, take: run.take };
}

function playRun(difficulty: Difficulty, seed: number, mode: BotMode = 'normal', maxSeconds = 1500): Run {
  const run = new Run({ levels: LEVELS, difficulty, seed });
  const bot = new Bot(mode);
  for (let i = 0; i < maxSeconds / STEP && run.phase !== 'done'; i++) run.step(STEP, bot.frame(run));
  return run;
}

describe('the bot beats every room', () => {
  for (const [i, level] of LEVELS.entries())
    it(`${level.id} on Easy within par × 3 (seeds 1–3)`, () => {
      for (const seed of [1, 2, 3]) {
        const r = playRoom(i, 'easy', seed, level.par * 3);
        expect(r.cleared, `seed ${seed}`).toBe(true);
        expect(r.time).toBeLessThanOrEqual(level.par * 3);
      }
    });

  it('beats every room on Normal (seed 1)', () => {
    for (const [i, level] of LEVELS.entries()) expect(playRoom(i, 'normal', 1).cleared, level.id).toBe(true);
  });
});

describe('Dad', () => {
  it('is technically winnable, emotionally not: every room falls to the bot sometimes, the full run rarely', () => {
    const seeds = Array.from({ length: 10 }, (_, k) => k + 1);
    const rates = LEVELS.map((_, i) => seeds.filter((s) => playRoom(i, 'dad', s, 300).cleared).length / seeds.length);
    const easy = LEVELS.map((_, i) => [1, 2, 3].filter((s) => playRoom(i, 'easy', s).cleared).length / 3);
    const full = seeds.filter((s) => playRun('dad', s).result().completed).length / seeds.length;
    console.log(`Dad room completion (10 seeds): ${LEVELS.map((l, i) => `${l.id} ${Math.round(rates[i]! * 100)}%`).join(', ')}; full run ${Math.round(full * 100)}%`);
    for (const r of rates) expect(r).toBeGreaterThan(0);
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(avg(rates)).toBeLessThan(avg(easy));
    expect(full).toBeLessThan(0.5);
  }, 120_000);
});

describe('the cinematic autopilot', () => {
  it('gets caught once in room 1, hides, touches the pizza, uses a massage and finishes the run (Normal)', () => {
    const run = new Run({ levels: LEVELS, difficulty: 'normal', seed: 1 });
    const bot = new Bot('cinematic');
    let hid = false, pizza = false, massage = false;
    const screams: number[] = [];
    for (let i = 0; i < 1500 / STEP && run.phase !== 'done'; i++) {
      run.step(STEP, bot.frame(run));
      hid ||= run.room.sock.hidden;
      for (const e of run.events) {
        if (e.type === 'scream') screams.push(run.levelIndex);
        if (e.type === 'unlock' && e.id === 'no-pizza') pizza = true;
        if (e.type === 'unlock' && e.id === 'no-dependencies') massage = true;
      }
    }
    expect(run.result().completed).toBe(true);
    expect(screams[0]).toBe(0);
    expect(hid).toBe(true);
    expect(pizza).toBe(true);
    expect(massage).toBe(true);
  }, 60_000);
});
