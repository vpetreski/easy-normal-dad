import { describe, expect, it } from 'vitest';
import type { LevelDef, Progress } from '../../src/contracts';
import { STEP } from '../../src/contracts';
import { Bot } from '../../src/game/bot';
import { tileCenter } from '../../src/game/grid';
import { Run, progressAfterClear, progressAfterRun, progressAfterStart } from '../../src/game/run';
import { PHASE, PROMPT, SCORE } from '../../src/game/tuning';
import { LEVELS } from '../../src/levels';
import { furn, input, put, testLevel } from '../../src/game/testkit';

// A safe room: the washer is boxed in (it can never reach the sock), items in a row, the exit on the right.
const SAFE = [
  '##########################',
  '#........................#',
  '#.S.c.b.k.g.z.m..........E',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#................#####...#',
  '#................#.W.#...#',
  '#................#####...#',
  '#........................#',
  '##########################',
];
const safe = (extra: Partial<LevelDef> = {}) => testLevel(SAFE, [furn('door', 25, 2, 1, 1, false, false)], { par: 60, ...extra });

function play(run: Run, seconds: number, inp = input()) {
  for (let i = 0; i < Math.round(seconds / STEP); i++) run.step(STEP, inp);
}
function toPlay(run: Run) {
  let guard = 0;
  while (run.phase !== 'play' && guard++ < 1000) run.step(STEP, input());
}
function touch(run: Run, tx: number, ty: number) {
  run.room.teleport(tx, ty);
  run.step(STEP, input());
}

describe('scoring', () => {
  it('adds item values, then the time and takes bonuses when the room is cleared', () => {
    const run = new Run({ levels: [safe(), safe()], difficulty: 'normal', seed: 3 });
    toPlay(run);
    touch(run, 4, 2); // coin
    touch(run, 6, 2); // button
    touch(run, 8, 2); // brick pickup
    touch(run, 10, 2); // the key (guitar pick): the door opens
    expect(run.room.doorOpen).toBe(true);
    expect(run.room.itemScore).toBe(SCORE.coin + SCORE.button + SCORE.brick + SCORE.pick);
    const roomTime = run.roomTime;
    touch(run, 25, 2);
    expect(run.phase).toBe('clear');
    const timeBonus = Math.round((60 - (roomTime + STEP)) * SCORE.timeBonus);
    expect(run.score).toBe(SCORE.coin + SCORE.button + SCORE.brick + SCORE.pick + timeBonus + 3 * SCORE.takeBonus);
    expect(run.unlocked).toContain('ghost-sock');
    expect(run.unlocked).toContain('first-pair');
  });

  it('the exit stays shut until the key item is found', () => {
    const run = new Run({ levels: [safe()], difficulty: 'normal' });
    toPlay(run);
    touch(run, 24, 2);
    run.room.teleport(25, 2);
    play(run, 0.2);
    expect(run.phase).toBe('play');
    expect(run.room.sock.x).toBeLessThan(tileCenter(25, 2).x - 10);
  });
});

describe('takes', () => {
  it('caught → scream → clapperboard → take 2 with the items kept', () => {
    const run = new Run({ levels: [safe()], difficulty: 'normal', seed: 5 });
    toPlay(run);
    touch(run, 4, 2);
    run.requestCatch();
    run.step(STEP, input());
    expect(run.phase).toBe('caught');
    expect(run.events.find((e) => e.type === 'scream')).toEqual({ type: 'scream', take: 1 });
    play(run, PHASE.caught + 0.05);
    expect(run.phase).toBe('clapper');
    let snapped = false;
    for (let i = 0; i < 200 && run.phase === 'clapper'; i++) { run.step(STEP, input()); snapped ||= run.snapped; }
    expect(snapped).toBe(true);
    expect(run.phase).toBe('play');
    expect(run.take).toBe(2);
    expect(run.room.items.find((i) => i.kind === 'coin')!.taken).toBe(true);
    expect(run.score).toBe(SCORE.coin);
  });

  it('screams take 1, 2, 3, then take 4 for every later catch', () => {
    const run = new Run({ levels: [safe()], difficulty: 'easy' });
    const screams: number[] = [];
    for (let c = 0; c < 6; c++) {
      toPlay(run);
      run.requestCatch();
      run.step(STEP, input());
      for (const e of run.events) if (e.type === 'scream') screams.push(e.take);
      play(run, PHASE.caught + PHASE.clapper + PHASE.wrap + 0.2);
    }
    expect(screams).toEqual([1, 2, 3, 4, 4, 4]);
  });

  it("after take 4: that's a wrap — Easy/Normal start again on take 1, Dad goes back to the menu", () => {
    for (const d of ['normal', 'dad'] as const) {
      const run = new Run({ levels: [safe()], difficulty: d });
      for (let c = 0; c < 4; c++) {
        toPlay(run);
        run.requestCatch();
        play(run, PHASE.caught + 0.05);
      }
      expect(run.phase).toBe('wrap');
      play(run, PHASE.wrap + 0.05);
      if (d === 'dad') {
        expect(run.phase).toBe('lost');
        play(run, PHASE.lost + 0.05);
        expect(run.phase).toBe('done');
        expect(run.result().completed).toBe(false);
      } else {
        expect(run.phase).toBe('intro');
        expect(run.take).toBe(1);
      }
    }
  });

  it('restart only while the room is being played: never after a clear, a wrap or a Dad loss', () => {
    // Dad: caught on take 4 → wrap → lost; a restart in any of these must not escape the loss
    const dad = new Run({ levels: [safe()], difficulty: 'dad' });
    toPlay(dad);
    expect(dad.canRestart).toBe(true);
    for (let c = 0; c < 4; c++) {
      toPlay(dad);
      dad.requestCatch();
      dad.step(STEP, input());
      expect(dad.phase).toBe('caught');
      expect(dad.canRestart).toBe(c < 3); // the last catch has no takes left
      play(dad, PHASE.caught + 0.05);
    }
    expect(dad.phase).toBe('wrap');
    expect(dad.canRestart).toBe(false);
    dad.restartRoom();
    expect(dad.phase).toBe('wrap');
    play(dad, PHASE.wrap + 0.05);
    expect(dad.phase).toBe('lost');
    dad.restartRoom();
    expect(dad.phase).toBe('lost');
    // a cleared room: restart would count the room twice
    const run = new Run({ levels: [safe(), safe()], difficulty: 'normal' });
    toPlay(run);
    run.requestWin();
    run.step(STEP, input());
    expect(run.phase).toBe('clear');
    const takesUsed = run.takesUsed;
    run.restartRoom();
    expect(run.phase).toBe('clear');
    expect(run.takesUsed).toBe(takesUsed);
    expect(run.rooms).toHaveLength(1);
  });

  it('winning on take 4 unlocks take-four', () => {
    const run = new Run({ levels: [safe()], difficulty: 'normal' });
    for (let c = 0; c < 3; c++) {
      toPlay(run);
      run.requestCatch();
      play(run, PHASE.caught + PHASE.clapper + 0.1);
    }
    toPlay(run);
    expect(run.take).toBe(4);
    run.requestWin();
    run.step(STEP, input());
    expect(run.unlocked).toContain('take-four');
  });
});

describe('prompts', () => {
  it('the pizza: the room pauses, Dad says no, a slice floats away, no-pizza', () => {
    const run = new Run({ levels: [safe()], difficulty: 'normal' });
    toPlay(run);
    touch(run, 12, 2);
    expect(run.room.prompt?.mode).toBe('dad-says-no');
    const t0 = run.time;
    const events: string[] = [];
    for (let i = 0; i < Math.round((PROMPT.pizzaAuto + 0.1) / STEP) && run.room.prompt; i++) {
      run.step(STEP, input({ yesPressed: true }));
      for (const e of run.events) events.push(e.type === 'unlock' ? `unlock:${e.id}` : e.type === 'say' ? `say:${e.key}` : e.type);
    }
    expect(run.time - t0).toBeLessThan(STEP * 1.5); // paused while Dad decides
    expect(run.room.prompt).toBeNull();
    expect(events).toContain('unlock:no-pizza');
    expect(events).toContain('say:game.pizza.taken');
  });

  it('Dad: prompts pop up on schedule, a timeout boosts the machine, a yes scores', () => {
    const run = new Run({ levels: [safe()], difficulty: 'dad', seed: 11 });
    toPlay(run);
    let t = 0;
    while (!run.room.prompt && t < 40) { run.step(STEP, input()); t += STEP; }
    expect(run.room.prompt).not.toBeNull();
    expect(t).toBeGreaterThanOrEqual(PROMPT.dadEveryMin * 0.6 - 0.1);
    expect(t).toBeLessThanOrEqual(PROMPT.dadEveryMax * 0.6 + 0.1);
    // the game does not pause
    const before = run.time;
    play(run, PROMPT.timeout + 0.05);
    expect(run.time).toBeGreaterThan(before + PROMPT.timeout - 0.01);
    expect(run.room.prompt).toBeNull();
    expect(run.room.boostT).toBeGreaterThan(0);
    // the next one, answered yes
    t = 0;
    while (!run.room.prompt && t < 40) { run.step(STEP, input()); t += STEP; }
    expect(t).toBeGreaterThanOrEqual(PROMPT.dadEveryMin - 0.1 - PROMPT.boostTime);
    const id = run.room.prompt!.id;
    const score = run.room.itemScore;
    run.step(STEP, input({ yesPressed: true }));
    if (id === 'faster') expect(run.room.boostT).toBeGreaterThan(0);
    else expect(run.room.itemScore).toBe(score + SCORE.promptBonus);
  });
});

describe('prompts: pizza queue, timer, yes-man', () => {
  // the pizza tile sits at (12, 2) in SAFE
  it('a pizza picked up during a Dad prompt waits until that prompt is answered', () => {
    const run = new Run({ levels: [safe()], difficulty: 'dad', seed: 11 });
    toPlay(run);
    let t = 0;
    while (!run.room.prompt && t < 40) { run.step(STEP, input()); t += STEP; }
    const dad = run.room.prompt!;
    expect(dad.mode).toBe('answer');
    touch(run, 12, 2);
    expect(run.room.prompt).toBe(dad); // not replaced
    expect(run.room.pizzaQueued).toBe(true);
    run.step(STEP, input({ yesPressed: true }));
    run.step(STEP, input());
    expect(run.room.prompt?.id).toBe('pizza');
    expect(run.room.prompt?.mode).toBe('dad-says-no');
    expect(run.room.nextPrompt).toBeGreaterThan(0);
  });

  it('the Dad prompt timer never stays spent: a new interval starts when a prompt opens', () => {
    const run = new Run({ levels: [safe()], difficulty: 'dad', seed: 11 });
    toPlay(run);
    let t = 0;
    while (!run.room.prompt && t < 40) { run.step(STEP, input()); t += STEP; }
    expect(run.room.nextPrompt).toBeGreaterThanOrEqual(PROMPT.dadEveryMin);
    // caught with the prompt open: the next take does not open one at once
    run.requestCatch();
    play(run, PHASE.caught + PHASE.clapper + 0.1);
    toPlay(run);
    expect(run.take).toBe(2);
    expect(run.room.nextPrompt).toBeGreaterThan(1);
    run.step(STEP, input());
    expect(run.room.prompt).toBeNull();
  });

  it('a yes to "go faster" counts too, and yes-man is checked after a Dad loss', () => {
    const run = new Run({ levels: [safe()], difficulty: 'dad', seed: 11 });
    toPlay(run);
    const room = run.room;
    room.prompt = { id: 'faster', t: 0, mode: 'answer', timeout: PROMPT.timeout };
    room.answerPrompt('yes');
    expect(room.promptsYes).toBe(1);
    expect(room.boostT).toBeGreaterThan(0);
    // nine more yeses, then lose on Dad without clearing a room
    for (let i = 0; i < 9; i++) {
      room.prompt = { id: 'sock', t: 0, mode: 'answer', timeout: PROMPT.timeout };
      room.answerPrompt('yes');
    }
    const unlocks: string[] = [];
    for (let c = 0; c < 4; c++) {
      toPlay(run);
      run.requestCatch();
      for (let i = 0; i < Math.round((PHASE.caught + 0.05) / STEP); i++) {
        run.step(STEP, input());
        for (const e of run.events) if (e.type === 'unlock') unlocks.push(e.id);
      }
    }
    expect(run.promptsAnswered).toBeGreaterThanOrEqual(10);
    expect(unlocks).toContain('yes-man');
  });

  it('achievements earned by a pause-menu restart reach the scene with the next step', () => {
    const run = new Run({ levels: [safe()], difficulty: 'dad', seed: 11 });
    toPlay(run);
    for (let i = 0; i < 10; i++) {
      run.room.prompt = { id: 'sock', t: 0, mode: 'answer', timeout: PROMPT.timeout };
      run.room.answerPrompt('yes');
    }
    run.restartRoom();
    run.step(STEP, input());
    expect(run.events).toContainEqual({ type: 'unlock', id: 'yes-man' });
  });
});

describe('prompts and dashing', () => {
  it('dashing (Space, Shift, pad A) never answers a Dad prompt; Y does', () => {
    const run = new Run({ levels: [safe()], difficulty: 'dad', seed: 11 });
    toPlay(run);
    let t = 0;
    while (!run.room.prompt && t < 40) { run.step(STEP, input()); t += STEP; }
    expect(run.room.prompt).not.toBeNull();
    run.step(STEP, input({ dash: true, dashPressed: true, confirmPressed: true, move: { x: 1, y: 0 } }));
    expect(run.room.prompt).not.toBeNull();
    run.step(STEP, input({ yesPressed: true }));
    expect(run.room.prompt).toBeNull();
  });
});

describe('determinism and progress', () => {
  it('the same seed and the same inputs give the same run', () => {
    const snap = () => {
      const run = new Run({ levels: LEVELS, difficulty: 'normal', levelIndex: 1, seed: 42 });
      const bot = new Bot('normal');
      for (let i = 0; i < 60 * 20; i++) run.step(STEP, bot.frame(run));
      const r = run.room;
      return JSON.stringify({ s: [r.sock.x, r.sock.y], m: r.machines.map((m) => [m.x, m.y, m.state]), sc: run.score, t: run.take });
    };
    expect(snap()).toEqual(snap());
  });

  it('progress helpers unlock levels, record best times and count runs', () => {
    const p: Progress = { best: { easy: null, normal: null, dad: null }, unlocked: { easy: 0, normal: 0, dad: 0 }, achievements: [], dadWins: 0, runs: 0 };
    expect(progressAfterStart(p).runs).toBe(1);
    expect(progressAfterClear(p, 'easy', 0, 5).unlocked.easy).toBe(1);
    expect(progressAfterClear(p, 'easy', 4, 5).unlocked.easy).toBe(4);
    const r = { difficulty: 'dad' as const, time: 300, score: 1, takesUsed: 5, itemsFound: 1, itemsTotal: 2, promptsAnswered: 0, completed: true };
    const after = progressAfterRun({ ...p, best: { easy: 200, normal: 250, dad: null } }, r, true);
    expect(after.progress.best.dad).toBe(300);
    expect(after.progress.dadWins).toBe(1);
    expect(after.unlock).toContain('hall-of-socks');
    expect(progressAfterRun(p, { ...r, completed: false }, true).progress).toBe(p);
  });

  it('only a full run sets a best time, counts a Dad win or earns hall-of-socks', () => {
    const p: Progress = { best: { easy: 200, normal: 250, dad: null }, unlocked: { easy: 4, normal: 4, dad: 4 }, achievements: [], dadWins: 0, runs: 3 };
    const r = { difficulty: 'dad' as const, time: 90, score: 1, takesUsed: 2, itemsFound: 1, itemsTotal: 2, promptsAnswered: 0, completed: true };
    // a run started from a later room: nothing recorded, no "New record!"
    const partial = progressAfterRun(p, { ...r, fullRun: false });
    expect(partial.progress).toBe(p);
    expect(partial.newRecord).toBe(false);
    expect(partial.unlock).toEqual([]);
    // the full run: the record, the Dad win and the full drawer
    const full = progressAfterRun(p, { ...r, fullRun: true });
    expect(full.newRecord).toBe(true);
    expect(full.progress.best.dad).toBe(90);
    expect(full.progress.dadWins).toBe(1);
    expect(full.unlock).toEqual(['hall-of-socks']);
    // a slower full run keeps the old best and is no record
    const slower = progressAfterRun(full.progress, { ...r, time: 120, fullRun: true });
    expect(slower.newRecord).toBe(false);
    expect(slower.progress.best.dad).toBe(90);
  });

  it('the run result says whether the run started from the first room', () => {
    const fromTop = new Run({ levels: [safe(), safe()], difficulty: 'normal' });
    expect(fromTop.result().fullRun).toBe(true);
    const later = new Run({ levels: [safe(), safe()], difficulty: 'normal', levelIndex: 1 });
    expect(later.result().fullRun).toBe(false);
  });

  it('a put() helper sanity check keeps maps 26 wide', () => {
    expect(put(SAFE, [[3, 3, 'c']])[3]!.length).toBe(26);
  });
});
