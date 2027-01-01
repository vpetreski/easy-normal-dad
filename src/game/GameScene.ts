// The game scene: runs the simulation (src/game/run.ts) at the fixed step and draws it — floor, rugs, pickups,
// y-sorted furniture/sock/machines, particles, lighting, film look, HUD, touch controls and overlays.
import type {
  Furniture, HudState, InputFrame, LightDef, LoopHandle, MusicId, PermissionPromptSpec, Rect, Scene, SceneParams,
  RoomTheme, Services, SockPose, Take, Vec2,
} from '../contracts';
import { ROOM_X, ROOM_Y, TILE, VIEW_W } from '../contracts';
import * as artModule from '../art';
import { clamp, easeOutCubic } from '../engine/math';
import { Rng } from '../engine/rng';
import { LEVELS } from '../levels';
import { PauseMenu, PermissionPrompt, drawHud, drawLevelIntro, drawText, drawTouchControls } from '../ui';
import { Bot } from './bot';
import type { BotMode } from './bot';
import { tileCenter, toTile } from './grid';
import type { GameEvent } from './room';
import { Run, progressAfterClear, progressAfterRun, progressAfterStart } from './run';
import { PHASE } from './tuning';
import './strings';

const { art } = artModule;
// Art extras beyond ArtApi (src/art/index.ts); feature-checked so the scene also runs against a bare ArtApi.
type DoorFn = (ctx: CanvasRenderingContext2D, f: Furniture, open: number, theme?: RoomTheme) => void;
type RadiatorFn = (ctx: CanvasRenderingContext2D, rect: Rect, broken: number) => void;
type PuddleFn = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, t: number) => void;
type SliceFn = (ctx: CanvasRenderingContext2D, x: number, y: number, size: number, angle?: number) => void;
const extra = artModule as unknown as { drawDoor?: DoorFn; drawRadiator?: RadiatorFn; drawPuddle?: PuddleFn; drawPizzaSlice?: SliceFn };

interface Floater {
  /** i18n key: translated at render time so a language switch mid-game applies at once. */
  key: string;
  x: number;
  y: number;
  t: number;
  slice: boolean;
}

/** URL options for test and film automation (only honoured with ?debug / ?film). */
function urlOptions(debug: boolean): { autopilot: BotMode | null; seed: number | null } {
  if (!debug || typeof location === 'undefined') return { autopilot: null, seed: null };
  const q = new URLSearchParams(location.search);
  const a = q.get('autopilot');
  const seed = q.get('seed');
  return {
    autopilot: a === null ? null : a === 'cinematic' ? 'cinematic' : 'normal',
    seed: seed !== null && Number.isFinite(Number(seed)) ? Number(seed) : null,
  };
}

/**
 * Puddles and loose plastic bricks are map tiles the art API does not draw (drawFloor only knows walls), so the
 * scene draws them: a glossy puddle and a small brick lying at an angle.
 */
function drawFloorDetail(ctx: CanvasRenderingContext2D, map: string[], t: number): void {
  map.forEach((row, ty) => {
    for (let tx = 0; tx < row.length; tx++) {
      const c = row[tx];
      const x = ROOM_X + tx * TILE, y = ROOM_Y + ty * TILE;
      if (c === '~' && extra.drawPuddle) {
        extra.drawPuddle(ctx, x + TILE / 2, y + TILE / 2, TILE * 1.05, t + tx * 0.7 + ty * 0.3);
      } else if (c === '~') {
        ctx.fillStyle = 'rgba(96, 150, 210, 0.45)';
        ctx.beginPath();
        ctx.ellipse(x + TILE / 2, y + TILE / 2, TILE * 0.55, TILE * 0.42, (tx * 7 + ty) % 3 * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = `rgba(230, 245, 255, ${0.35 + 0.15 * Math.sin(t * 2 + tx + ty)})`;
        ctx.beginPath();
        ctx.ellipse(x + TILE * 0.38, y + TILE * 0.38, 7, 3, -0.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (c === 'x') {
        ctx.save();
        ctx.translate(x + TILE / 2, y + TILE / 2);
        ctx.rotate(((tx * 13 + ty * 7) % 5) * 0.4 - 0.8);
        ctx.fillStyle = ['#e2483d', '#3d7be2', '#f2c230', '#3dbb6a'][(tx + ty) % 4]!;
        ctx.fillRect(-12, -7, 24, 14);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.35)';
        for (const sx of [-6, 6]) {
          ctx.beginPath();
          ctx.arc(sx, -1, 3.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    }
  });
}

export function createGameScene(s: Services, p: SceneParams): Scene {
  const difficulty = p.difficulty ?? s.settings.lastDifficulty ?? 'normal';
  const opts = urlOptions(s.debug);
  const seed = opts.seed ?? (s.debug ? 1 : 1 + s.progress.runs);
  const run = new Run({ levels: LEVELS, difficulty, levelIndex: p.levelIndex ?? 0, seed });
  const bot = opts.autopilot ? new Bot(opts.autopilot) : null;
  const particles = art.createParticles();
  const fx = new Rng(seed ^ 0xf11e);
  const floaters: Floater[] = [];
  let t = 0;
  let shake = 0;
  let paused: PauseMenu | null = null;
  let prompt: { ui: PermissionPrompt; room: unknown } | null = null;
  let loops: { washer: LoopHandle | null; dryer: LoopHandle | null; room: unknown } = { washer: null, dryer: null, room: null };
  let tension = 0;
  let sniffT = 0;
  let stepT = 0;
  /** The room take whose caught line and scream subtitle are on screen (0 = none); text comes from s.t() at render. */
  let caughtTake = 0;
  /** Interpolation: positions at the previous step (sock, then machines), per room. */
  let prev: { room: unknown; pts: Vec2[] } | null = null;
  let doorAnim = 0;
  let pauseRequested = false;
  let wallsCache: { level: number; walls: boolean[][] } | null = null;
  let lastLevel = -1;
  let introSnapped = false;
  let finished = false;
  let hintT = 0;
  /** From the reunion on the machine loops stay off for good (ensureLoops must not bring the rumble back). */
  let loopsOff = false;

  const lang = () => s.settings.lang;
  const level = () => run.level;
  const room = () => run.room;

  const musicFor = (): MusicId => {
    const m = level().music;
    if (difficulty === 'dad' && (m === 'house' || m === 'office')) return 'dad';
    return m;
  };

  const stopLoops = (fade = 0.3) => {
    loops.washer?.stop(fade);
    loops.dryer?.stop(fade);
    loops = { washer: null, dryer: null, room: null };
  };

  /** No machine loops once the room is over: clear, reunion, lost, done (and for good from the reunion on). */
  const loopsAllowed = () =>
    !loopsOff && run.phase !== 'clear' && run.phase !== 'reunion' && run.phase !== 'lost' && run.phase !== 'done';

  const ensureLoops = () => {
    if (!loopsAllowed()) {
      if (loops.washer || loops.dryer) stopLoops(0.6);
      return;
    }
    const r = room();
    if (loops.room === r) return;
    stopLoops(0.2);
    loops.room = r;
    loops.washer = s.audio.loop(r.level.boss ? 'spinCycle' : 'washerRumble', { volume: 0, rate: 1 });
    loops.dryer = r.machines.some((m) => m.kind === 'dryer') ? s.audio.loop('dryerHum', { volume: 0, rate: 1 }) : null;
  };

  const onLevel = () => {
    if (run.levelIndex === lastLevel) return;
    lastLevel = run.levelIndex;
    s.audio.playMusic(musicFor(), 1.2);
    particles.clear();
    introSnapped = false;
    hintT = 0;
  };

  const say = (key: string, x: number, y: number, slice = false) => {
    floaters.push({ key, x: x + ROOM_X, y: y + ROOM_Y, t: 0, slice });
  };

  const handle = (e: GameEvent) => {
    switch (e.type) {
      case 'sfx': {
        const pan = e.x === undefined ? 0 : clamp((e.x + ROOM_X - VIEW_W / 2) / (VIEW_W / 2), -1, 1) * 0.6;
        const pitch = (e.pitch ?? 1) * (1 + (fx.next() - 0.5) * 0.08);
        s.audio.sfx(e.id, { volume: e.volume ?? 1, pitch, pan });
        break;
      }
      case 'particles':
        particles.emit(e.kind, e.x + ROOM_X, e.y + ROOM_Y, e.count, { speed: e.speed, spread: e.spread, angle: e.angle });
        break;
      case 'shake':
        if (!s.settings.reducedMotion) shake = Math.max(shake, e.amount);
        break;
      case 'unlock':
        s.unlock(e.id);
        break;
      case 'say':
        say(e.key, e.x, e.y, !!e.slice);
        if (e.slice) say('game.pizza.no', e.x, e.y - 34);
        break;
      case 'scream':
        // the recording follows the run's catches (takes 1-3, then 4); the text names the room's take, like the
        // clapperboard did ("Take 2" after the TAKE 2 slate, never "Take 4")
        s.audio.scream(e.take);
        caughtTake = run.take;
        break;
      case 'duck':
        s.audio.duck(e.amount, e.seconds);
        break;
      case 'hitstop':
        break;
    }
  };

  const promptSpec = (id: string, mode: PermissionPromptSpec['mode'], timeout?: number): PermissionPromptSpec => {
    const base = id === 'pizza' ? 'game.pizza' : `game.prompt.${id}`;
    const spec: PermissionPromptSpec = {
      action: s.t(`${base}.action`),
      preview: [s.t(`${base}.preview1`), s.t(`${base}.preview2`)],
      mode,
    };
    if (timeout !== undefined) spec.timeout = timeout;
    return spec;
  };

  const syncPrompt = (dt: number, input: InputFrame) => {
    const r = room();
    r.promptInputFromFrame = false;
    if (!r.prompt) {
      prompt = null;
      return;
    }
    if (!prompt || prompt.room !== r.prompt) {
      const pr = r.prompt;
      // resolved at render time, so a language switch mid-prompt shows the new language
      prompt = { ui: new PermissionPrompt(() => promptSpec(pr.id, pr.mode, pr.mode === 'answer' ? pr.timeout : undefined), s), room: pr };
    }
    const res = prompt.ui.update(dt, input);
    if (res !== 'pending') r.answerPrompt(res);
  };

  /** While a prompt is open, a tap on its answer buttons is only a tap (no dash on the right of the screen). */
  const syncNoDash = () => {
    s.touch.noDash = run.phase === 'play' && prompt && room().prompt ? prompt.ui.targets : undefined;
  };

  const finish = () => {
    if (finished) return;
    finished = true;
    loopsOff = true;
    stopLoops(0.5);
    const result = run.result();
    if (result.completed) {
      const { progress, unlock, newRecord } = progressAfterRun(s.progress, result);
      s.saveProgress(progress);
      for (const id of unlock) s.unlock(id);
      s.goto('win', { result: { ...result, newRecord } });
    } else s.goto('menu');
  };

  const stepAudio = (dt: number) => {
    ensureLoops();
    const r = room();
    const sock = r.sock;
    let target = 0;
    for (const m of r.machines) {
      const d = Math.hypot(m.x - sock.x, m.y - sock.y);
      const close = clamp(1 - d / 700, 0, 1);
      const asleep = m.state === 'asleep' || m.broken;
      const hunting = m.state === 'chase' || m.state === 'charge' || m.state === 'spin';
      const vol = paused ? 0 : asleep ? 0.06 : 0.12 + close * 0.55 + (hunting ? 0.15 : 0);
      const rate = asleep ? 0.6 : 0.85 + m.speed / 400 + (m.state === 'spin' ? 0.5 : m.state === 'charge' ? 0.25 + m.stateT * 0.4 : 0);
      const h = m.kind === 'washer' ? loops.washer : loops.dryer;
      h?.setVolume(vol, 0.15);
      h?.setRate(rate, 0.15);
      if (!asleep) target = Math.max(target, hunting ? 0.55 + close * 0.45 : close * 0.4);
    }
    if (run.phase !== 'play') target = run.phase === 'caught' ? 1 : 0;
    tension += (target - tension) * Math.min(1, dt * 3);
    s.audio.setTension(clamp(tension, 0, 1));
    // the sniff meter pings faster as the goal gets closer
    if (run.phase === 'play' && !paused) {
      const sn = r.sniff();
      sniffT -= dt;
      if (sniffT <= 0) {
        sniffT = 1.7 - sn * 1.35;
        s.audio.sfx('sniff', { volume: 0.18 + sn * 0.2, pitch: 0.8 + sn * 0.6 });
      }
      const sp = Math.hypot(sock.vx, sock.vy);
      stepT -= dt * (sp / 230);
      if (sp > 90 && !sock.hidden && stepT <= 0) {
        stepT = 0.28;
        s.audio.sfx('step', { volume: 0.25, pitch: 0.9 + fx.next() * 0.25 });
      }
    }
  };

  const update = (dt: number, input: InputFrame) => {
    t += dt;
    onLevel();
    // pause when the tab is hidden (visibilitychange), when the phone turns to portrait, or when the app asks
    const portrait = typeof document !== 'undefined' && document.body?.dataset.portrait === '1';
    const hidden = typeof document !== 'undefined' && document.hidden;
    // auto-pause can land in any phase: Restart is offered only where the run allows it (Resume/Quit otherwise)
    if ((pauseRequested || portrait || hidden) && !paused && run.phase !== 'done') paused = new PauseMenu(s, { restart: run.canRestart });
    pauseRequested = false;
    if (paused) {
      const r = paused.update(dt, input);
      if (r === 'resume') paused = null;
      else if (r === 'restart') {
        paused = null;
        run.restartRoom();
      } else if (r === 'quit') {
        paused = null;
        stopLoops(0.2);
        s.goto('menu');
        return;
      }
      stepAudio(dt);
      return;
    }
    if (run.phase === 'play' && (input.pausePressed || (input.backPressed && !room().prompt))) {
      paused = new PauseMenu(s, { restart: run.canRestart });
      s.audio.sfx('uiBack');
      return;
    }
    const r0 = room();
    prev = { room: r0, pts: [{ x: r0.sock.x, y: r0.sock.y }, ...r0.machines.map((m) => ({ x: m.x, y: m.y }))] };
    const frame = bot ? bot.frame(run) : input;
    if (run.phase === 'play') syncPrompt(dt, frame);
    const phaseBefore = run.phase;
    const levelBefore = run.levelIndex;
    run.step(dt, frame);
    for (const e of run.events) handle(e);
    // intro clapper snap
    if (run.phase === 'intro' && !introSnapped && run.phaseT >= 0.6) {
      introSnapped = true;
      s.audio.sfx('clapper');
    }
    if (run.phase !== 'intro') introSnapped = run.phase === 'play' ? true : introSnapped;
    if (phaseBefore !== run.phase) {
      if (run.phase === 'intro') introSnapped = false;
      if (run.phase === 'clear' || run.phase === 'reunion') {
        s.saveProgress(progressAfterClear(s.progress, difficulty, levelBefore, LEVELS.length));
        if (run.phase === 'reunion') {
          loopsOff = true;
          stopLoops(1);
        }
      }
      if (run.phase === 'play' && phaseBefore !== 'play') caughtTake = 0;
    }
    if (run.levelIndex !== levelBefore) onLevel();
    if (run.phase === 'done') finish();
    syncNoDash();
    particles.update(dt);
    doorAnim = room().doorOpen ? Math.min(1, doorAnim + dt * 2.5) : 0;
    for (const f of floaters) f.t += dt;
    for (let i = floaters.length - 1; i >= 0; i--) if (floaters[i]!.t > (floaters[i]!.slice ? 2.6 : 2)) floaters.splice(i, 1);
    shake = Math.max(0, shake - dt * 40);
    hintT += dt;
    if (run.phase === 'play' && !paused) {
      // ambient particles from machines (zzz handled by the sim; suds trail from events)
      if (room().massageT > 0 && Math.floor(t * 2) !== Math.floor((t - dt) * 2)) {
        const w = room().washer;
        particles.emit('zzz', w.x + ROOM_X + 12, w.y + ROOM_Y - w.r, 1);
      }
    }
    stepAudio(dt);
  };

  // ───────────────────────────── rendering

  // built once per level: the art caches the floor on this array's identity (the exit stays a wall; the door
  // piece is drawn over it)
  const walls = (): boolean[][] => {
    if (!wallsCache || wallsCache.level !== run.levelIndex)
      wallsCache = { level: run.levelIndex, walls: level().map.map((r) => [...r].map((c) => c === '#' || c === 'E')) };
    return wallsCache.walls;
  };

  /** Render position between the last two steps (smooth at 120 Hz); no blending across a reset or a teleport. */
  const lerpPos = (i: number, x: number, y: number, alpha: number): Vec2 => {
    const p = prev && prev.room === room() ? prev.pts[i] : undefined;
    if (!p || Math.hypot(p.x - x, p.y - y) > 40) return { x, y };
    return { x: p.x + (x - p.x) * alpha, y: p.y + (y - p.y) * alpha };
  };
  let alphaNow = 1;

  const hint = (): string | undefined => {
    const r = room();
    if (run.phase !== 'play') return undefined;
    if (r.massageT > 0) return s.t('game.hint.massage');
    if (r.sock.hidden) return s.t('game.hint.hidden');
    if (r.machines.some((m) => m.state === 'chase' && m.kind === 'washer' && m.sees)) return r.level.boss ? s.t(difficulty === 'dad' && !r.pairVisible ? 'game.hint.bossDad' : 'game.hint.boss') : s.t('game.hint.hide');
    if (run.levelIndex === 0 && run.take === 1 && hintT < 7) return s.t(s.touch.enabled ? 'game.hint.moveTouch' : 'game.hint.move');
    if (r.level.boss) return s.t(r.pairVisible ? 'game.hint.pair' : difficulty === 'dad' ? 'game.hint.bossDad' : 'game.hint.boss');
    if (r.machines.some((m) => m.kind === 'dryer') && hintT < 6) return s.t('game.hint.dryer');
    if (r.level.goal === 'exit') return s.t(r.doorOpen ? 'game.hint.exit' : 'game.hint.key');
    return undefined;
  };

  const sniffShown = (): number => {
    const v = room().sniff();
    if (difficulty !== 'dad') return v;
    // on Dad the nose lies a little
    return clamp(v + Math.sin(t * 2.3) * 0.12 + Math.sin(t * 5.1 + 1) * 0.06, 0, 1);
  };

  const hud = (): HudState => {
    const r = room();
    const h: HudState = {
      levelIndex: run.levelIndex,
      levelCount: LEVELS.length,
      levelName: level().name[lang()],
      take: run.take,
      score: run.score + r.itemScore,
      time: run.time,
      items: r.itemsFound,
      itemsTotal: r.itemsTotal,
      dashCharge: clamp(1 - r.sock.dashCd / 1.1, 0, 1),
      sniff: sniffShown(),
      massage: r.massageT,
      difficulty,
    };
    if (r.level.boss) h.bossHealth = clamp(1 - r.washer.hits / 3, 0, 1);
    const hn = hint();
    if (hn) h.hint = hn;
    return h;
  };

  const sockPose = (): SockPose => {
    const sk = room().sock;
    const p = lerpPos(0, sk.x, sk.y, alphaNow);
    return {
      x: p.x + ROOM_X, y: p.y + ROOM_Y, angle: sk.angle, vx: sk.vx, vy: sk.vy, t: sk.t, dashing: sk.dashT > 0,
      hidden: sk.hidden, scared: sk.scared, caught: sk.caught || run.phase === 'caught', variant: 'hero',
      happy: run.phase === 'reunion',
    };
  };

  const renderWorld = (ctx: CanvasRenderingContext2D) => {
    const r = room();
    const lv = level();
    art.drawFloor(ctx, lv.theme, walls(), t);
    // the door in the wall, then rugs
    lv.furniture.forEach((f) => {
      if (f.kind === 'door') {
        if (extra.drawDoor) extra.drawDoor(ctx, f, doorAnim, lv.theme);
        else art.drawFurniture(ctx, f, lv.theme, t);
        if (r.doorOpen && !extra.drawDoor) {
          ctx.fillStyle = 'rgba(255, 214, 140, 0.35)';
          ctx.fillRect(ROOM_X + f.x * TILE, ROOM_Y + f.y * TILE, f.w * TILE, f.h * TILE);
        }
      }
    });
    for (const f of lv.furniture) if (f.kind === 'rug') art.drawFurniture(ctx, f, lv.theme, t);
    drawFloorDetail(ctx, lv.map, t);
    // pickups
    for (const it of r.items) {
      if (it.taken) continue;
      const c = tileCenter(it.tx, it.ty);
      art.drawPickup(ctx, { kind: it.kind, x: c.x + ROOM_X, y: c.y + ROOM_Y, t: t + it.id * 0.37, lit: lv.darkness[difficulty] < 0.3 || r.isLit(c) });
    }
    // y-sorted: furniture, machines, the sock and its pair
    const draws: { y: number; draw: () => void }[] = [];
    lv.furniture.forEach((f, i) => {
      if (f.kind === 'rug' || f.kind === 'door') return;
      draws.push({
        y: (f.y + f.h) * TILE,
        draw: () => {
          if (i === r.grid.radiator && extra.drawRadiator) {
            extra.drawRadiator(ctx, { x: ROOM_X + f.x * TILE, y: ROOM_Y + f.y * TILE, w: f.w * TILE, h: f.h * TILE }, r.radiatorBroken ? 1 : clamp(r.washer.hits / 3, 0, 1));
          } else if (!(i === r.grid.radiator && r.radiatorBroken)) art.drawFurniture(ctx, f, lv.theme, t);
          if (i === r.grid.radiator && !extra.drawRadiator) {
            // dents, one per hit
            ctx.fillStyle = 'rgba(20, 16, 30, 0.55)';
            for (let k = 0; k < r.washer.hits; k++) {
              ctx.beginPath();
              ctx.ellipse(ROOM_X + (f.x + 0.6 + k * (f.w - 1.2) / 2) * TILE, ROOM_Y + (f.y + 0.5) * TILE, 9, 6, 0, 0, Math.PI * 2);
              ctx.fill();
            }
          }
        },
      });
    });
    r.machines.forEach((m, mi) => {
      const mp = lerpPos(mi + 1, m.x, m.y, alphaNow);
      draws.push({
        y: mp.y + m.r,
        draw: () => art.drawMachine(ctx, {
          kind: m.kind, x: mp.x + ROOM_X, y: mp.y + ROOM_Y, angle: m.angle, state: m.state, stateT: m.stateT, t: m.t,
          rage: m.rage, boss: m.boss || undefined, health: m.boss ? clamp(1 - m.hits / 3, 0, 1) : undefined,
        }),
      });
    });
    const pair = r.grid.pair;
    if (pair && r.pairVisible) {
      const c = tileCenter(pair.tx, pair.ty);
      draws.push({
        y: c.y + 15,
        draw: () => art.drawSock(ctx, {
          // the pair faces the hero
          x: c.x + ROOM_X, y: c.y + ROOM_Y, angle: Math.atan2(r.sock.y - c.y, r.sock.x - c.x), vx: 0, vy: 0, t: t + 1.3, dashing: false, hidden: false,
          scared: 0, caught: false, variant: 'pair', happy: run.phase === 'reunion',
        }),
      });
    }
    const sk = r.sock;
    const skp = lerpPos(0, sk.x, sk.y, alphaNow);
    const under = sk.hidden ? r.hideableUnder(sk) : -1;
    const sy = under >= 0 ? (lv.furniture[under]!.y + lv.furniture[under]!.h) * TILE + 1 : skp.y + 15;
    draws.push({ y: sy, draw: () => art.drawSock(ctx, sockPose()) });
    draws.sort((a, b) => a.y - b.y);
    for (const d of draws) d.draw();
    particles.draw(ctx);
    // lighting: the room's lights (torches sweep), plus the open door glowing
    const lights: LightDef[] = r.lights.slice();
    const ex = r.grid.exit;
    if (ex && r.doorOpen) lights.push({ x: ex.tx + 0.5, y: ex.ty + 0.5, radius: 3, color: '#ffd48a', intensity: 0.8, kind: 'lamp' });
    if (pair && r.pairVisible) lights.push({ x: pair.tx + 0.5, y: pair.ty + 0.5, radius: 2.5, color: '#ff9fd0', intensity: 0.7, kind: 'lamp' });
    const dark = clamp(lv.darkness[difficulty] - (s.settings.highContrast ? 0.15 : 0), 0, 1);
    art.drawLighting(ctx, lights, dark, t, { x: skp.x + ROOM_X, y: skp.y + ROOM_Y });
    // Easy: the sniff arrow points the way
    if (difficulty === 'easy' && run.phase === 'play' && !sk.hidden) {
      const a = r.sniffAngle();
      if (a !== null) {
        const ax = skp.x + ROOM_X + Math.cos(a) * 34, ay = skp.y + ROOM_Y + Math.sin(a) * 34;
        ctx.save();
        ctx.translate(ax, ay);
        ctx.rotate(a);
        ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 6);
        ctx.fillStyle = '#ffe9a8';
        ctx.beginPath();
        ctx.moveTo(9, 0);
        ctx.lineTo(-5, -7);
        ctx.lineTo(-2, 0);
        ctx.lineTo(-5, 7);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    }
  };

  const renderFloaters = (ctx: CanvasRenderingContext2D) => {
    for (const f of floaters) {
      const life = f.slice ? 2.6 : 2;
      const k = f.t / life;
      ctx.globalAlpha = clamp(1.4 - k * 1.4, 0, 1);
      if (f.slice) {
        // the slice floats away toward the top of the screen
        const y = f.y - easeOutCubic(k) * (f.y - 30);
        const x = f.x + Math.sin(f.t * 3) * 18;
        if (extra.drawPizzaSlice) extra.drawPizzaSlice(ctx, x, y, 30, -Math.PI / 2 + Math.sin(f.t * 2) * 0.4);
        else {
        ctx.fillStyle = '#ffcc55';
        ctx.beginPath();
        ctx.moveTo(x, y - 14);
        ctx.lineTo(x - 11, y + 10);
        ctx.lineTo(x + 11, y + 10);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#c8442f';
        ctx.beginPath();
        ctx.arc(x - 2, y + 3, 2.6, 0, Math.PI * 2);
        ctx.arc(x + 3, y - 3, 2.2, 0, Math.PI * 2);
        ctx.fill();
        }
        drawText(ctx, s.t(f.key), x, y + 30, { size: 18, align: 'center', shadow: true });
      } else drawText(ctx, s.t(f.key), f.x, f.y - f.t * 22, { size: 20, align: 'center', shadow: true, weight: 700 });
      ctx.globalAlpha = 1;
    }
  };

  const sceneLabel = () => s.t('game.scene', { n: run.levelIndex + 1 });

  const renderOverlays = (ctx: CanvasRenderingContext2D) => {
    const ph = run.phase;
    const lv = level();
    if (ph === 'intro') {
      const k = run.phaseT / PHASE.intro;
      art.drawClapperboard(ctx, run.take, clamp(run.phaseT / 1.1, 0, 1), sceneLabel());
      if (run.phaseT > 0.9) drawLevelIntro(ctx, lv.name[lang()], lv.tagline[lang()], clamp((k - 0.4) / 0.6, 0, 1));
    } else if (ph === 'clapper') {
      art.drawClapperboard(ctx, Math.min(4, run.take + (run.phaseT < PHASE.clapper * PHASE.clapperSnap ? 1 : 0)) as Take, run.phaseT / PHASE.clapper, sceneLabel());
    } else if (ph === 'caught') {
      if (caughtTake) {
        drawText(ctx, s.t(`game.caught.${caughtTake}`), 640, 330, { size: 40, align: 'center', shadow: true, weight: 700 });
        drawText(ctx, s.t('game.caught.sub', { n: caughtTake }), 640, 680, { size: 20, align: 'center', shadow: true, color: '#ffe9a8' });
      }
    } else if (ph === 'wrap' || ph === 'lost') {
      ctx.fillStyle = 'rgba(10, 8, 16, 0.5)';
      ctx.fillRect(0, 0, 1280, 720);
      const key = ph === 'lost' || difficulty === 'dad' ? 'game.lost' : 'game.wrap';
      drawText(ctx, s.t(key), 640, 340, { size: 52, align: 'center', shadow: true, weight: 700 });
      if (ph === 'wrap' && difficulty !== 'dad') drawText(ctx, s.t('game.wrap.retry'), 640, 390, { size: 24, align: 'center', shadow: true });
    } else if (ph === 'clear') {
      drawText(ctx, s.t('game.clear'), 640, 330, { size: 52, align: 'center', shadow: true, weight: 700 });
      const rec = run.rooms[run.rooms.length - 1];
      if (rec) drawText(ctx, `${rec.time.toFixed(1)} s · ${rec.itemsFound}/${rec.itemsTotal}`, 640, 375, { size: 22, align: 'center', shadow: true, font: 'mono' });
    } else if (ph === 'reunion') {
      drawText(ctx, s.t('game.reunion'), 640, 300, { size: 56, align: 'center', shadow: true, weight: 700 });
      drawText(ctx, s.t('win.cheer'), 640, 680, { size: 20, align: 'center', shadow: true, color: '#ffe9a8' });
      if (run.phaseT < 0.1) particles.emit('confetti', 640, 280, 4);
    }
    if (prompt && room().prompt) prompt.ui.render(ctx);
  };

  const render = (ctx: CanvasRenderingContext2D, alpha = 1) => {
    alphaNow = paused || run.phase !== 'play' ? 1 : clamp(alpha, 0, 1);
    ctx.save();
    if (shake > 0 && !s.settings.reducedMotion) ctx.translate((fx.next() - 0.5) * shake, (fx.next() - 0.5) * shake);
    renderWorld(ctx);
    renderFloaters(ctx);
    ctx.restore();
    art.drawFilmLook(ctx, t, s.settings.reducedMotion ? 0.35 : 0.6);
    drawHud(ctx, hud(), s);
    if (s.touch.enabled) {
      // fade the controls when the sock (or what it is heading for) is underneath them
      const sk = room().sock;
      const sx = sk.x + ROOM_X, sy = sk.y + ROOM_Y;
      const tv = s.touch;
      const underDash = Math.hypot(sx - tv.dashCenter.x, sy - tv.dashCenter.y) < tv.dashRadius + 50;
      const stick = tv.stick;
      const underStick = stick ? Math.hypot(sx - stick.origin.x, sy - stick.origin.y) < 110 : sx < 300 && sy > 480;
      ctx.save();
      ctx.globalAlpha = underDash || underStick ? 0.35 : 1;
      drawTouchControls(ctx, tv);
      ctx.restore();
    }
    renderOverlays(ctx);
    if (paused) paused.render(ctx);
  };

  // ───────────────────────────── debug bridge (tests and the film renderer)

  s.bridge.state = () => {
    const r = room();
    const sk = r.sock;
    const st = toTile(sk);
    const phase = run.phase === 'play' && r.prompt ? 'prompt' : run.phase;
    return {
      scene: 'game',
      phase,
      runPhase: run.phase,
      phaseT: Math.round(run.phaseT * 1000) / 1000,
      paused: !!paused,
      pauseTargets: paused ? paused.targets.map((x) => x.id) : [],
      difficulty,
      seed,
      autopilot: bot?.mode ?? null,
      levelIndex: run.levelIndex,
      levelId: level().id,
      levelCount: LEVELS.length,
      take: run.take,
      catches: run.catches,
      caughtTake,
      score: run.score + r.itemScore,
      time: Math.round(run.time * 1000) / 1000,
      roomTime: Math.round(run.roomTime * 1000) / 1000,
      sock: {
        x: Math.round(sk.x + ROOM_X), y: Math.round(sk.y + ROOM_Y), tx: st.tx, ty: st.ty,
        hidden: sk.hidden, lit: sk.lit, dashing: sk.dashT > 0, caught: sk.caught,
      },
      machines: r.machines.map((m) => {
        const mt = toTile(m);
        return {
          kind: m.kind, boss: m.boss, state: m.state, x: Math.round(m.x + ROOM_X), y: Math.round(m.y + ROOM_Y),
          tx: mt.tx, ty: mt.ty, hits: m.hits, rage: Math.round(m.rage * 100) / 100, sees: m.sees,
        };
      }),
      items: r.items.map((i) => ({ kind: i.kind, tx: i.tx, ty: i.ty, taken: i.taken })),
      itemsFound: r.itemsFound,
      itemsTotal: r.itemsTotal,
      keyTaken: r.keyTaken,
      doorOpen: r.doorOpen,
      exit: r.grid.exit,
      pair: r.grid.pair,
      pairVisible: r.pairVisible,
      radiatorBroken: r.radiatorBroken,
      massage: Math.round(r.massageT * 100) / 100,
      prompt: r.prompt ? { id: r.prompt.id, mode: r.prompt.mode, t: Math.round(r.prompt.t * 100) / 100 } : null,
      promptsAnswered: run.promptsAnswered,
      botGoal: bot?.goal ? { kind: bot.goal.kind, tx: bot.goal.tile.tx, ty: bot.goal.tile.ty } : null,
      rooms: run.rooms.map((x) => ({ levelIndex: x.levelIndex, time: Math.round(x.time * 100) / 100, take: x.take })),
    };
  };
  s.bridge.teleport = (tx, ty) => room().teleport(tx, ty);
  s.bridge.win = () => run.requestWin();
  s.bridge.caught = () => run.requestCatch();
  // not in the DebugBridge contract yet: lets the app (or a test) open the pause menu
  (s.bridge as typeof s.bridge & { pause?: () => void }).pause = () => { pauseRequested = true; };
  const onVisibility = () => { if (typeof document !== 'undefined' && document.hidden) pauseRequested = true; };

  return {
    enter() {
      onLevel();
      if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibility);
      if (run.startLevel === 0) s.saveProgress(progressAfterStart(s.progress));
    },
    exit() {
      stopLoops(0.2);
      s.touch.noDash = undefined;
      if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibility);
    },
    update,
    render,
  };
}
