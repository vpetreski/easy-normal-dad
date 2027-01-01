// The game and win scenes with fake services (no canvas): audio loops, the pause menu and what the screen says.
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LoopId, SceneParams, Services } from '../../src/contracts';
import { STEP } from '../../src/contracts';
import { emptyInput } from '../../src/engine/input';
import { createGameScene } from '../../src/game/GameScene';
import { createWinScene } from '../../src/scenes/win';
import { translate } from '../../src/ui/i18n';

interface Fake extends Services {
  loopsStarted: LoopId[];
  loopsLive: number;
  went: string[];
}

function fakeServices(): Fake {
  const settings = { lang: 'en' as const, master: 1, music: 0.7, sfx: 0.9, reducedMotion: false, highContrast: false, lastDifficulty: 'normal' as const };
  let progress = { best: { easy: null, normal: null, dad: null }, unlocked: { easy: 0, normal: 0, dad: 0 }, achievements: [], dadWins: 0, runs: 0 };
  const f: Fake = {
    loopsStarted: [],
    loopsLive: 0,
    went: [],
    audio: {
      sfx: () => {}, duck: () => {}, playMusic: () => {}, unlock: async () => {}, unlocked: true, stopMusic: () => {},
      setTension: () => {}, scream: () => {}, setVolumes: () => {}, suspend: () => {}, resume: () => {}, events: [],
      loop: (id: LoopId) => {
        f.loopsStarted.push(id);
        f.loopsLive++;
        let stopped = false;
        return { setVolume() {}, setRate() {}, stop() { if (!stopped) { stopped = true; f.loopsLive--; } } };
      },
    },
    settings,
    saveSettings: (n) => Object.assign(settings, n),
    get progress() { return progress; },
    saveProgress: (p) => { progress = p as typeof progress; },
    t: (k, v) => translate(settings.lang, k, v),
    goto: (id) => { f.went.push(id); },
    now: () => 0,
    debug: true,
    unlock: () => {},
    touch: { enabled: false, stick: null, dashDown: false, dashCenter: { x: 0, y: 0 }, dashRadius: 1, pauseCenter: { x: 0, y: 0 }, pauseRadius: 1 },
    bridge: {},
  } as Fake;
  return f;
}

const state = (s: Services) => s.bridge.state!() as { runPhase: string; paused: boolean; levelIndex: number; take: number };

function start(params: SceneParams) {
  const s = fakeServices();
  const scene = createGameScene(s, params);
  scene.enter?.();
  const step = (n = 1, input = emptyInput()) => { for (let i = 0; i < n; i++) scene.update(STEP, input); };
  const until = (phase: string, max = 60 * 30) => {
    for (let i = 0; i < max && state(s).runPhase !== phase; i++) step();
    expect(state(s).runPhase).toBe(phase);
  };
  return { s, scene, step, until };
}

describe('GameScene audio loops', () => {
  it('the machine rumble stops at the reunion and never comes back', () => {
    const { s, step, until } = start({ difficulty: 'normal', levelIndex: 4 });
    until('play');
    step(5);
    expect(s.loopsLive).toBeGreaterThan(0);
    s.bridge.win!();
    step();
    expect(state(s).runPhase).toBe('reunion');
    const started = s.loopsStarted.length;
    step(60);
    expect(s.loopsStarted.length).toBe(started);
    expect(s.loopsLive).toBe(0);
    until('done');
    expect(s.loopsLive).toBe(0);
    expect(s.went).toContain('win');
  });

  it('no loops while a room is cleared; the next room starts its own', () => {
    const { s, step, until } = start({ difficulty: 'normal', levelIndex: 0 });
    until('play');
    step(2);
    s.bridge.win!();
    step(2);
    expect(state(s).runPhase).toBe('clear');
    step(10);
    expect(s.loopsLive).toBe(0);
    until('play');
    step(2);
    expect(state(s).levelIndex).toBe(1);
    expect(s.loopsLive).toBeGreaterThan(0);
  });
});

describe('GameScene pause menu', () => {
  const pauseIds = (s: Services) => (s.bridge.state!() as { pauseTargets: string[] }).pauseTargets;
  const pause = (s: Services) => (s.bridge as { pause?: () => void }).pause!();

  it('offers Restart while playing, only Resume and Quit once the room is cleared', () => {
    const { s, step, until } = start({ difficulty: 'normal', levelIndex: 0 });
    until('play');
    pause(s);
    step();
    expect(state(s).paused).toBe(true);
    expect(pauseIds(s)).toContain('restart');
    step(1, { ...emptyInput(), pausePressed: true });
    expect(state(s).paused).toBe(false);
    s.bridge.win!();
    step();
    expect(state(s).runPhase).toBe('clear');
    pause(s);
    step();
    expect(state(s).paused).toBe(true);
    expect(pauseIds(s)).not.toContain('restart');
    expect(pauseIds(s)).toEqual(expect.arrayContaining(['resume', 'quit']));
  });
});

describe('GameScene caught line', () => {
  it('names the room take (what the clapperboard said), not the run-wide catch count', () => {
    const { s, step, until } = start({ difficulty: 'normal', levelIndex: 0 });
    until('play');
    step(2);
    s.bridge.caught!();
    step();
    expect(state(s).runPhase).toBe('caught');
    expect((s.bridge.state!() as { caughtTake: number }).caughtTake).toBe(1);
    until('play');
    s.bridge.win!();
    step();
    until('play');
    expect(state(s).levelIndex).toBe(1);
    step(2);
    s.bridge.caught!();
    step();
    const st = s.bridge.state!() as { caughtTake: number; catches: number; take: number };
    expect(st.catches).toBe(2);
    expect(st.take).toBe(1);
    expect(st.caughtTake).toBe(1);
  });
});

/** A 2D context that draws nothing and keeps the text it is given. */
function textCtx(said: string[]): CanvasRenderingContext2D {
  const gradient = { addColorStop() {} };
  return new Proxy({} as Record<string | symbol, unknown>, {
    get(target, prop) {
      if (prop in target) return target[prop];
      if (prop === 'fillText') return (text: string) => said.push(text);
      if (prop === 'measureText') return (text: string) => ({ width: text.length * 10 });
      if (prop === 'createLinearGradient' || prop === 'createRadialGradient') return () => gradient;
      return () => {};
    },
  }) as unknown as CanvasRenderingContext2D;
}

describe('win scene', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows a subtitle while the kids cheer', () => {
    vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => textCtx([]) }) }); // sprites
    const s = fakeServices();
    const sounds: string[] = [];
    s.audio.sfx = (id) => { sounds.push(id); };
    const scene = createWinScene(s, {});
    const frame = () => {
      const said: string[] = [];
      scene.update(STEP, emptyInput());
      scene.render(textCtx(said), 1);
      return said;
    };
    expect(frame()).not.toContain('[kids cheer]');
    let said: string[] = [];
    for (let i = 0; i < 60 * 4 && !sounds.includes('cheer'); i++) said = frame();
    expect(sounds).toContain('cheer');
    expect(said).toContain('[kids cheer]');
  });
});
