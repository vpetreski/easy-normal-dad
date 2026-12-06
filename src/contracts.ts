/**
 * Contracts between the modules of Easy, Normal, Dad.
 *
 * Every module codes against these types, never against another module's internals:
 *   src/engine  — loop, input, scenes, storage, rng, math (shared runtime)
 *   src/art     — everything drawn (procedural vector art + lighting + particles)
 *   src/audio   — music, SFX, the scream
 *   src/game    — simulation: physics, AI, pickups, the GameScene
 *   src/levels  — level data
 *   src/ui      — text, HUD, overlays, i18n, touch controls
 *   src/scenes  — boot, title (terminal intro), menu, win, credits
 *
 * Coordinates: one logical canvas of VIEW_W x VIEW_H "design pixels" (letterboxed to the window, crisp at
 * devicePixelRatio). A room is COLS x ROWS tiles of TILE px, drawn at ROOM_X, ROOM_Y. Angles in radians.
 * Time: seconds. The simulation steps at a fixed 60 Hz (STEP).
 */

export const VIEW_W = 1280;
export const VIEW_H = 720;
export const TILE = 48;
export const COLS = 26;
export const ROWS = 14;
export const ROOM_X = (VIEW_W - COLS * TILE) / 2; // 16
export const ROOM_Y = 40; // a 40 px HUD strip above the room; 8 px below
export const STEP = 1 / 60;

export type Difficulty = 'easy' | 'normal' | 'dad';
export type Lang = 'en' | 'es';
export type Take = 1 | 2 | 3 | 4;

export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

// ───────────────────────────────────────────── input

/** The unified, device-independent input of one frame (keyboard, gamepad, touch merge into this). */
export interface InputFrame {
  /** Movement, each axis in [-1, 1], length <= 1. */
  move: Vec2;
  /** Held this frame. */
  dash: boolean;
  /** Edge-triggered: true only on the frame the button went down. */
  dashPressed: boolean;
  confirmPressed: boolean; // Enter / Space / A / tap on a button
  backPressed: boolean; // Esc / Backspace / B
  pausePressed: boolean; // P / Esc in game / Start
  yesPressed: boolean; // Y / Enter / pad Y (permission prompts) — never the dash buttons (Space, Shift, pad A)
  noPressed: boolean; // N
  upPressed: boolean; // menu navigation edges
  downPressed: boolean;
  leftPressed: boolean;
  rightPressed: boolean;
  /** Any key, button or touch this frame (for "press any key" and audio unlock). */
  anyPressed: boolean;
  /** Last pointer tap in design pixels this frame, if any. */
  tap: Vec2 | null;
  /** The device that produced the latest input; UI shows matching prompts. */
  device: 'keyboard' | 'gamepad' | 'touch';
}

// ───────────────────────────────────────────── scenes

export interface Scene {
  /** Called once when the scene becomes active. */
  enter?(from?: string): void;
  exit?(): void;
  /** Fixed-step update (dt === STEP). */
  update(dt: number, input: InputFrame): void;
  /** Draw in design pixels; alpha is the interpolation factor between the last two steps. */
  render(ctx: CanvasRenderingContext2D, alpha: number): void;
}

export type SceneId = 'boot' | 'title' | 'menu' | 'game' | 'win' | 'credits';

export interface SceneParams {
  difficulty?: Difficulty;
  levelIndex?: number;
  result?: RunResult;
}

/** Shared services every scene receives. */
export interface Services {
  audio: AudioApi;
  settings: Settings;
  saveSettings(next: Partial<Settings>): void;
  progress: Progress;
  saveProgress(next: Progress): void;
  t(key: string, vars?: Record<string, string | number>): string;
  goto(scene: SceneId, params?: SceneParams): void;
  /** Seconds since boot (real time, not paused). */
  now(): number;
  /** True when the page was opened with ?debug or ?film (test and film hooks enabled). */
  debug: boolean;
  /** Unlock an achievement (saved + toast shown by the app overlay). No-op when already unlocked. */
  unlock(id: AchievementId): void;
  /** Touch overlay state (src/ui draws it in game when touch.enabled). */
  touch: TouchView;
  /** The active scene fills these so ?debug / ?film automation can drive it (window.__END__). */
  bridge: DebugBridge;
}

export interface DebugBridge {
  state?: () => unknown;
  teleport?: (tileX: number, tileY: number) => void;
  win?: () => void;
  caught?: () => void;
}

/** What the touch overlay needs to draw itself (the engine reports; src/ui draws). */
export interface TouchView {
  enabled: boolean; // a touch device was used
  stick: { origin: Vec2; knob: Vec2 } | null; // design px while the left thumb is down
  dashDown: boolean;
  dashCenter: Vec2;
  dashRadius: number;
  pauseCenter: Vec2;
  pauseRadius: number;
  /** Rects (design px) where a tap is only a tap: no dash, no stick (the open prompt's answer buttons). */
  noDash?: Rect[];
}

// ───────────────────────────────────────────── persistence

export interface Settings {
  lang: Lang;
  master: number; // 0..1
  music: number; // 0..1
  sfx: number; // 0..1
  reducedMotion: boolean;
  highContrast: boolean;
  lastDifficulty: Difficulty;
}

export interface Progress {
  /** Best full-run time in seconds per difficulty (null = never finished). */
  best: Record<Difficulty, number | null>;
  /** Highest level index unlocked per difficulty (0-based). */
  unlocked: Record<Difficulty, number>;
  achievements: AchievementId[];
  dadWins: number;
  runs: number;
}

export type AchievementId =
  | 'first-pair' // finish level 1
  | 'take-four' // win a level on the last take
  | 'no-pizza' // get told no about the pizza
  | 'no-dependencies' // use a head massage
  | 'lint-collector' // collect every item in a level
  | 'ghost-sock' // finish a level without being seen
  | 'speed-sock' // finish the game under the par time
  | 'dad-won' // beat the game on Dad
  | 'yes-man' // answer 10 permission prompts
  | 'hall-of-socks'; // finish on all three difficulties

export interface RunResult {
  difficulty: Difficulty;
  time: number;
  score: number;
  takesUsed: number;
  itemsFound: number;
  itemsTotal: number;
  promptsAnswered: number;
  completed: boolean;
  /** The run started from the first room (only full runs set best times, Dad wins and hall-of-socks). */
  fullRun?: boolean;
  /** This run set a new best time (decided once, by progressAfterRun; the win scene only displays it). */
  newRecord?: boolean;
}

// ───────────────────────────────────────────── audio

export type MusicId = 'title' | 'laundry' | 'house' | 'office' | 'dad' | 'boss' | 'victory' | 'credits';

export type SfxId =
  | 'step' // soft sock footstep
  | 'dash' // whoosh
  | 'bump' // sock into furniture
  | 'coin'
  | 'button'
  | 'brick' // plastic brick pickup (and the "ouch" stepping on one)
  | 'pick' // guitar pick pickup
  | 'massage' // power-up start (relaxing chime)
  | 'snore' // machine asleep
  | 'machineAlert' // machine spots the sock (alarm beep)
  | 'machineCharge' // telegraph before the spin dash
  | 'machineSpin' // the spin dash itself
  | 'machineThud' // machine hits a wall / furniture
  | 'machineLose' // machine loses track (sad descending beeps)
  | 'dryerWake'
  | 'hide' // sock dives under furniture
  | 'unhide'
  | 'sniff' // sniff meter ping (pitch = closeness)
  | 'slip' // puddle
  | 'clapper' // clapperboard snap
  | 'prompt' // permission prompt appears
  | 'promptYes'
  | 'promptNo'
  | 'pizza' // pizza box opens
  | 'door' // exit door opens
  | 'reunion' // the two socks meet
  | 'levelClear'
  | 'gameOver'
  | 'uiMove'
  | 'uiSelect'
  | 'uiBack'
  | 'typing' // one terminal keystroke
  | 'achievement'
  | 'cheer'; // kids' "yay" (synth)

/** A long-running sound you control (machine rumble, dryer hum). */
export interface LoopHandle {
  setVolume(v: number, rampSeconds?: number): void;
  setRate(r: number, rampSeconds?: number): void;
  stop(fadeSeconds?: number): void;
}

export type LoopId = 'washerRumble' | 'dryerHum' | 'spinCycle';

export interface AudioApi {
  /** Must be called from a user gesture; resolves when sound can play. Safe to call repeatedly. */
  unlock(): Promise<void>;
  readonly unlocked: boolean;
  /** Load (if needed) and crossfade to a music track. Same id playing = no-op. */
  playMusic(id: MusicId, fadeSeconds?: number): void;
  stopMusic(fadeSeconds?: number): void;
  /** 0..1: raises tension (filter opens, a layer or the tempo feel lifts) as the machine gets closer. */
  setTension(x: number): void;
  /** Duck music briefly (screams, prompts). */
  duck(amount: number, seconds: number): void;
  sfx(id: SfxId, opts?: { volume?: number; pitch?: number; pan?: number }): void;
  loop(id: LoopId, opts?: { volume?: number; rate?: number }): LoopHandle;
  /** The sock's scream. Take 3 has a sniff in it. Take 4 is the one in the game. */
  scream(take: Take): void;
  setVolumes(v: { master?: number; music?: number; sfx?: number }): void;
  /** Pause everything (tab hidden / game paused) and resume. */
  suspend(): void;
  resume(): void;
  /** Event log for the film renderer: every sound started, with its start time on the audio clock. */
  readonly events: AudioEvent[];
}

export interface AudioEvent {
  t: number; // seconds since boot on the sim clock (see FilmClock)
  kind: 'music' | 'musicStop' | 'sfx' | 'scream' | 'loop' | 'loopStop' | 'tension' | 'duck';
  id: string;
  opts?: Record<string, number>;
}

// ───────────────────────────────────────────── art

export type RoomTheme = 'laundry' | 'hallway' | 'kids' | 'office' | 'spin';

export type FurnitureKind =
  | 'washer-idle' // a second, harmless washer (decor)
  | 'dryer-idle'
  | 'laundry-basket'
  | 'shelf'
  | 'cabinet'
  | 'bed' // hideable
  | 'couch' // hideable
  | 'desk' // hideable (under it)
  | 'office-chair'
  | 'bookshelf'
  | 'toy-box'
  | 'plant'
  | 'rug' // not solid
  | 'radiator'
  | 'shoe-rack'
  | 'ironing-board'
  | 'monitor-desk' // desk with monitor, keyboard and the terminal glowing
  | 'pizza-box'
  | 'duvet-booth' // the recording booth: a chair under a duvet (hideable)
  | 'lamp' // floor lamp (also a light source)
  | 'door'; // exit door in a wall

export interface Furniture {
  kind: FurnitureKind;
  /** In tiles, relative to the room's top-left. */
  x: number;
  y: number;
  w: number;
  h: number;
  /** 0, 90, 180 or 270 degrees; art draws the piece rotated within its rect. */
  rot?: 0 | 90 | 180 | 270;
  solid: boolean;
  hideable: boolean;
}

export interface LightDef {
  /** Tile coordinates of the light's centre. */
  x: number;
  y: number;
  radius: number; // tiles
  color: string; // css colour
  intensity: number; // 0..1
  kind: 'lamp' | 'torch' | 'window' | 'monitor';
  /** Torch lights point; 0 = right. */
  angle?: number;
  spread?: number; // radians, cone width for torches
  flicker?: number; // 0..1
}

export interface SockPose {
  x: number; // design px, centre
  y: number;
  /** Facing angle. */
  angle: number;
  vx: number;
  vy: number;
  t: number; // seconds alive (animation clock)
  dashing: boolean;
  hidden: boolean; // under furniture: draw only the toe peeking out
  scared: number; // 0..1, the machine is close (eyes widen, shiver)
  caught: boolean; // being sucked in / screaming
  variant: 'hero' | 'pair'; // hero: pink with a bear; pair: its matching twin
  happy?: boolean; // reunion
}

export type MachineState = 'idle' | 'patrol' | 'chase' | 'search' | 'charge' | 'spin' | 'stunned' | 'asleep';

export interface MachinePose {
  kind: 'washer' | 'dryer';
  x: number;
  y: number;
  angle: number; // which way it is facing / moving
  state: MachineState;
  stateT: number; // seconds in the current state (telegraph animations)
  t: number;
  /** 0..1 how angry (door glow, drum speed). */
  rage: number;
  boss?: boolean; // final level: bigger, with health pips
  health?: number; // 0..1 for the boss
}

export type PickupKind = 'coin' | 'button' | 'brick' | 'pick' | 'massage' | 'pizza' | 'pair';

export interface PickupPose {
  kind: PickupKind;
  x: number;
  y: number;
  t: number;
  /** Seen within light? Pickups in the dark draw only a faint glint. */
  lit: boolean;
}

export type ParticleKind = 'dust' | 'suds' | 'sparkle' | 'lint' | 'zzz' | 'heart' | 'water' | 'steam' | 'confetti' | 'pepperoni';

/** What src/art exports (src/art/index.ts). Pure drawing: no state except the particle system. */
export interface ArtApi {
  drawFloor(ctx: CanvasRenderingContext2D, theme: RoomTheme, walls: boolean[][], t: number): void;
  drawFurniture(ctx: CanvasRenderingContext2D, f: Furniture, theme: RoomTheme, t: number): void;
  drawSock(ctx: CanvasRenderingContext2D, p: SockPose): void;
  drawMachine(ctx: CanvasRenderingContext2D, p: MachinePose): void;
  drawPickup(ctx: CanvasRenderingContext2D, p: PickupPose): void;
  /** Darkness over the room with light holes (lights + the sock's own glow). darkness 0..1. */
  drawLighting(ctx: CanvasRenderingContext2D, lights: LightDef[], darkness: number, t: number, sock?: Vec2): void;
  /** Film grain + vignette over the whole view (the "film set" look). */
  drawFilmLook(ctx: CanvasRenderingContext2D, t: number, intensity: number): void;
  /** The clapperboard snapping shut: progress 0..1 across its animation; take number written in chalk. */
  drawClapperboard(ctx: CanvasRenderingContext2D, take: Take, progress: number, scene: string): void;
  createParticles(): Particles;
}

export interface Particles {
  emit(kind: ParticleKind, x: number, y: number, count: number, opts?: { speed?: number; spread?: number; angle?: number }): void;
  update(dt: number): void;
  draw(ctx: CanvasRenderingContext2D): void;
  clear(): void;
  readonly count: number;
}

// ───────────────────────────────────────────── levels

/**
 * Map legend (one char per tile, ROWS strings of COLS chars):
 *   '#' wall            '.' floor           '~' puddle (slippery)   'x' plastic brick on the floor (ouch: slows)
 *   'S' sock start      'W' washer start    'D' dryer start (Dad only; otherwise floor)
 *   'P' the pair sock on Easy/Normal        'R' the pair sock on Dad (behind the radiator)
 *   'E' exit door (opens when the level goal is met)
 *   'c' coin  'b' button  'k' brick pickup  'g' guitar pick  'm' head-massage power-up  'z' pizza
 * Furniture is listed separately (it sits on floor tiles and may cover several).
 */
export interface LevelDef {
  id: string;
  name: Record<Lang, string>;
  /** One-line joke under the level name. */
  tagline: Record<Lang, string>;
  theme: RoomTheme;
  map: string[];
  furniture: Furniture[];
  lights: LightDef[];
  music: MusicId;
  darkness: Record<Difficulty, number>;
  /** What finishes the level: reach the open exit, or find the pair (the final level, and wherever the pair is). */
  goal: 'exit' | 'pair';
  /** Washer speed multipliers per difficulty applied on top of the base tuning. */
  machineSpeed: Record<Difficulty, number>;
  /** The final level's washer is a boss. */
  boss?: boolean;
  par: number; // seconds, for speed-sock
}

// ───────────────────────────────────────────── HUD (drawn by src/ui, fed by src/game)

export interface HudState {
  levelIndex: number;
  levelCount: number;
  levelName: string;
  take: Take;
  score: number;
  time: number;
  items: number;
  itemsTotal: number;
  dashCharge: number; // 0..1
  sniff: number; // 0..1, how close the pair is (the sock smells its twin)
  massage: number; // seconds of machine sleep left (0 = none)
  difficulty: Difficulty;
  bossHealth?: number;
  hint?: string; // short contextual hint ("Hide under the bed!")
}

/** A Claude-Code-style permission prompt that pops up in game (pizza, and randomly on Dad). */
export interface PermissionPromptSpec {
  /** e.g. "Edit src/game/pizza.ts" */
  action: string;
  /** The diff-ish preview lines shown in the box. */
  preview: string[];
  /** Which answer the scene forces or expects. 'dad-says-no' = the pizza gag: the No is pressed for you. */
  mode: 'answer' | 'dad-says-no';
  /** Seconds before the prompt times out (Dad mode: the machine keeps moving while you dither). */
  timeout?: number;
}

/** Test and film hooks, installed on window.__END__ only with ?debug or ?film. */
export interface DebugHooks {
  scene(): SceneId;
  state(): unknown;
  goto(scene: SceneId, params?: SceneParams): void;
  /** Teleport the sock (tile coords). */
  teleport(x: number, y: number): void;
  /** Finish the current level as if the goal were met. */
  win(): void;
  /** Make the machine catch the sock now. */
  caught(): void;
  /** Step the simulation n fixed steps synchronously (film mode). */
  step(n: number): void;
  /** Override input for film/test automation. null = real devices. */
  setInput(frame: Partial<InputFrame> | null): void;
  audioEvents(): AudioEvent[];
  fps(): number;
}
