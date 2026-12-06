import type {
  AchievementId, DebugBridge, DebugHooks, InputFrame, Progress, Scene, SceneId, SceneParams, Services, Settings,
} from './contracts';
import { VIEW_H, VIEW_W } from './contracts';
import { Screen } from './engine/canvas';
import { Input } from './engine/input';
import { Loop } from './engine/loop';
import { loadProgress, loadSettings, saveProgress, saveSettings } from './engine/storage';
import { audioBufferToWav, createAudio, renderOffline, setAudioClock } from './audio';
import { translate } from './ui/i18n';
import { Toasts } from './ui';
import { createBootScene } from './scenes/boot';
import { createTitleScene } from './scenes/title';
import { createMenuScene } from './scenes/menu';
import { createWinScene } from './scenes/win';
import { createCreditsScene } from './scenes/credits';
import { createGameScene } from './game/GameScene';

type Factory = (s: Services, p: SceneParams) => Scene;

const FACTORIES: Record<SceneId, Factory> = {
  boot: createBootScene,
  title: createTitleScene,
  menu: createMenuScene,
  game: createGameScene,
  win: createWinScene,
  credits: createCreditsScene,
};

/** Wires engine, services and scenes together. One instance per page. */
export class App {
  readonly screen: Screen;
  readonly input: Input;
  readonly loop: Loop;
  readonly services: Services;
  private scene: Scene;
  private sceneId: SceneId = 'boot';
  private pending: { id: SceneId; params: SceneParams } | null = null;
  private settings: Settings = loadSettings();
  private progress: Progress = loadProgress();
  private toasts: Toasts;
  private simTime = 0;
  private lastInput: InputFrame | null = null;

  constructor(root: HTMLElement) {
    const params = new URLSearchParams(location.search);
    const debug = params.has('debug') || params.has('film');
    this.screen = new Screen(root);
    this.input = new Input(this.screen.canvas, (x, y) => this.screen.toDesign(x, y));
    const audio = createAudio();
    audio.setVolumes({ master: this.settings.master, music: this.settings.music, sfx: this.settings.sfx });
    this.input.onGesture = () => {
      if (!audio.unlocked) void audio.unlock();
    };
    const bridge: DebugBridge = {};
    // eslint-disable-next-line @typescript-eslint/no-this-alias
    const self = this;
    this.services = {
      audio,
      get settings() { return self.settings; },
      saveSettings: (next) => {
        this.settings = { ...this.settings, ...next };
        saveSettings(this.settings);
        audio.setVolumes({ master: this.settings.master, music: this.settings.music, sfx: this.settings.sfx });
      },
      get progress() { return self.progress; },
      saveProgress: (next) => {
        this.progress = next;
        saveProgress(next);
      },
      t: (key, vars) => translate(this.settings.lang, key, vars),
      goto: (id, p = {}) => {
        this.pending = { id, params: p };
      },
      now: () => this.simTime,
      debug,
      unlock: (id: AchievementId) => {
        if (this.progress.achievements.includes(id)) return;
        this.services.saveProgress({ ...this.progress, achievements: [...this.progress.achievements, id] });
        audio.sfx('achievement');
        this.toasts.achievement(id, this.services);
      },
      touch: this.input.touch,
      bridge,
    };
    this.toasts = new Toasts();
    this.scene = FACTORIES.boot(this.services, {});
    this.scene.enter?.();
    this.loop = new Loop((dt) => this.update(dt), (a) => this.render(a));
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) audio.suspend();
      else audio.resume();
    });
    if (debug) this.installHooks(params.has('film'));
  }

  start(): void {
    this.loop.start();
  }

  private switchScene(): void {
    if (!this.pending) return;
    const { id, params } = this.pending;
    this.pending = null;
    this.scene.exit?.();
    for (const k of Object.keys(this.services.bridge)) delete (this.services.bridge as Record<string, unknown>)[k];
    const from = this.sceneId;
    this.sceneId = id;
    this.scene = FACTORIES[id](this.services, params);
    this.scene.enter?.(from);
  }

  private update(dt: number): void {
    this.simTime += dt;
    const input = this.input.frame();
    this.lastInput = input;
    this.scene.update(dt, input);
    this.toasts.update(dt);
    this.switchScene();
  }

  private render(alpha: number): void {
    const ctx = this.screen.begin();
    ctx.fillStyle = '#0b0a10';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    this.scene.render(ctx, alpha);
    this.toasts.render(ctx, this.services);
  }

  private installHooks(film: boolean): void {
    if (film) {
      // Film mode: the page only advances when the renderer calls step(); sound is logged on the sim clock and
      // rendered offline afterwards, so picture and sound come from the same deterministic run.
      this.loop.manual = true;
      setAudioClock(this.services.audio, () => this.simTime);
    }
    const hooks: DebugHooks = {
      scene: () => this.sceneId,
      state: () => this.services.bridge.state?.() ?? null,
      goto: (id, p) => {
        this.services.goto(id, p);
        this.switchScene();
      },
      teleport: (x, y) => this.services.bridge.teleport?.(x, y),
      win: () => this.services.bridge.win?.(),
      caught: () => this.services.bridge.caught?.(),
      step: (n) => this.loop.step(n),
      setInput: (f) => this.input.setOverride(f),
      audioEvents: () => this.services.audio.events,
      fps: () => this.loop.fps,
    };
    const extra = {
      simTime: () => this.simTime,
      /** Render every logged sound from sim time 0 to `seconds` and return a 48 kHz WAV as base64 chunks. */
      renderAudio: async (
        seconds: number,
        volumes?: { master?: number; music?: number; sfx?: number },
      ): Promise<string[]> => {
        const buf = await renderOffline(this.services.audio.events, seconds, {
          sampleRate: 48000,
          volumes: volumes ?? { master: this.settings.master, music: this.settings.music, sfx: this.settings.sfx },
        });
        const bytes = new Uint8Array(audioBufferToWav(buf, { sampleRate: 48000 }));
        const chunks: string[] = [];
        for (let i = 0; i < bytes.length; i += 1 << 20) {
          let bin = '';
          const part = bytes.subarray(i, i + (1 << 20));
          for (let j = 0; j < part.length; j += 0x8000) bin += String.fromCharCode(...part.subarray(j, j + 0x8000));
          chunks.push(btoa(bin));
        }
        return chunks;
      },
    };
    (window as unknown as { __END__: DebugHooks & typeof extra }).__END__ = { ...hooks, ...extra };
    void this.lastInput;
  }
}
