// One room, one take: the sock, the machines, pickups, prompts and the goal. Pure simulation: it reads an
// InputFrame and emits GameEvents; the scene turns those into sound, particles and shake.
import type {
  AchievementId, Difficulty, InputFrame, LevelDef, LightDef, ParticleKind, PickupKind, SfxId, Take, Vec2,
} from '../contracts';
import { COLS, TILE } from '../contracts';
import { angleDiff, clamp } from '../engine/math';
import { Rng } from '../engine/rng';
import type { ItemDef } from './grid';
import { Geometry, RoomGrid, tileCenter, toTile } from './grid';
import type { Machine, MachineEvent, MachineWorld } from './machine';
import { createMachine, makePatrol, stepMachine } from './machine';
import { buildNav, distanceField } from './path';
import type { Nav } from './path';
import { BOSS, DRYER, MASSAGE, PROMPT, SCORE, SOCK, WASHER } from './tuning';

export type GameEvent =
  | { type: 'sfx'; id: SfxId; volume?: number; pitch?: number; x?: number }
  | { type: 'particles'; kind: ParticleKind; x: number; y: number; count: number; speed?: number; spread?: number; angle?: number }
  | { type: 'shake'; amount: number }
  | { type: 'hitstop'; seconds: number }
  | { type: 'unlock'; id: AchievementId }
  /** A floating line of text (string key); `slice` = the pizza slice floating away. */
  | { type: 'say'; key: string; x: number; y: number; slice?: boolean }
  | { type: 'scream'; take: Take }
  | { type: 'duck'; amount: number; seconds: number };

export interface SockState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  t: number;
  dashT: number;
  dashCd: number;
  graceT: number;
  hidden: boolean;
  stillT: number;
  slowT: number;
  drift: Vec2;
  lit: boolean;
  scared: number;
  caught: boolean;
  tile: number;
}

export interface ItemState extends ItemDef {
  taken: boolean;
}

/** Ids of Dad-mode prompts; their text lives in i18n as game.prompt.<id>.* */
export const DAD_PROMPTS = ['sock', 'faster', 'npm', 'dryer', 'lint', 'pair'] as const;
export type DadPromptId = (typeof DAD_PROMPTS)[number] | 'pizza';

export interface PromptState {
  id: DadPromptId;
  t: number;
  mode: 'answer' | 'dad-says-no';
  timeout: number;
}

export type PromptAnswer = 'yes' | 'no' | 'timeout';

export interface RoomOptions {
  level: LevelDef;
  levelIndex: number;
  difficulty: Difficulty;
  seed: number;
  take: Take;
  /** Items already collected in earlier takes of this room (kept across takes). */
  taken?: ReadonlySet<number>;
  /** Seconds until the next Dad prompt (carried across takes so retries do not reset the clock). */
  nextPrompt?: number;
  /** Boss radiator hits from earlier takes (the dents stay). */
  bossHits?: number;
}

const PICKUP_SFX: Record<PickupKind, SfxId> = {
  coin: 'coin', button: 'button', brick: 'brick', pick: 'pick', massage: 'massage', pizza: 'pizza', pair: 'reunion',
};

export const ITEM_VALUE: Record<PickupKind, number> = {
  coin: SCORE.coin, button: SCORE.button, brick: SCORE.brick, pick: SCORE.pick, massage: SCORE.massage, pizza: 0, pair: 0,
};

/** Items that count toward "items found" (the pizza is taken away from you, so it does not count). */
export const countsAsItem = (k: PickupKind): boolean => k !== 'pizza' && k !== 'pair';

export class Room {
  readonly level: LevelDef;
  readonly levelIndex: number;
  readonly difficulty: Difficulty;
  readonly take: Take;
  readonly grid: RoomGrid;
  readonly geo: Geometry;
  readonly rng: Rng;
  readonly sock: SockState;
  readonly machines: Machine[] = [];
  readonly items: ItemState[];
  t = 0;
  doorOpen = false;
  radiatorBroken = false;
  pairVisible: boolean;
  keyTaken = false;
  massageT = 0;
  boostT = 0;
  prompt: PromptState | null = null;
  nextPrompt: number;
  /** Set when the room is finished (exit reached or pair found). */
  cleared = false;
  caught = false;
  /** Any machine chased the sock in this take. */
  seen = false;
  /** Score earned from pickups in this take (the run adds it up). */
  itemScore = 0;
  promptsYes = 0;
  promptsTotal = 0;
  massagesUsed = 0;
  pizzaTold = false;
  /** The pizza was picked up while a Dad prompt was open: its prompt opens once that one is answered. */
  pizzaQueued = false;
  /** Hints the scene shows (i18n key under game.hint.*). */
  events: GameEvent[] = [];
  lights: LightDef[];
  /** When false the scene answers prompts through answerPrompt() (it owns the prompt UI). */
  promptInputFromFrame = true;
  private sockNav: Nav;
  private machineNav: Nav;
  private bossNav: Nav;
  private goalField: Float64Array | null = null;
  private goalKey = '';
  private sniffMax = 1;
  private lastStepT = 0;

  constructor(o: RoomOptions) {
    this.level = o.level;
    this.levelIndex = o.levelIndex;
    this.difficulty = o.difficulty;
    this.take = o.take;
    this.rng = new Rng(o.seed);
    this.grid = new RoomGrid(o.level, o.difficulty);
    this.geo = new Geometry(this.grid);
    const boss0 = !!o.level.boss;
    const start = tileCenter(this.grid.start.tx, this.grid.start.ty);
    this.sock = {
      x: start.x, y: start.y, vx: 0, vy: 0, angle: 0, t: 0, dashT: 0, dashCd: 0, graceT: 0.6, hidden: false,
      stillT: 0, slowT: 0, drift: { x: 0, y: 0 }, lit: false, scared: 0, caught: false, tile: -1,
    };
    this.items = this.grid.items.map((d) => ({ ...d, taken: o.taken?.has(d.id) ?? false }));
    this.keyTaken = this.items.some((i) => i.kind === 'pick' && i.taken);
    this.pizzaTold = this.items.some((i) => i.kind === 'pizza' && i.taken);
    this.doorOpen = this.level.goal === 'exit' && this.keyTaken;
    this.pairVisible = this.level.goal === 'pair' && !this.level.boss;
    this.geo.set(this.doorOpen, this.radiatorBroken);
    this.sockNav = buildNav(this.geo, SOCK.radius, 'sock');
    this.machineNav = buildNav(this.geo, WASHER.radius, 'machine');
    this.bossNav = boss0 ? buildNav(this.geo, BOSS.radius, 'machine') : this.machineNav;
    const boss = !!this.level.boss;
    const w = createMachine('washer', tileCenter(this.grid.washer.tx, this.grid.washer.ty), boss);
    w.patrol = makePatrol(boss ? this.bossNav : this.machineNav, this.grid.washer, this.rng);
    this.machines.push(w);
    if (this.grid.dryer) {
      const d = createMachine('dryer', tileCenter(this.grid.dryer.tx, this.grid.dryer.ty), false);
      d.patrol = makePatrol(this.machineNav, this.grid.dryer, this.rng);
      d.angle = -Math.PI / 2;
      this.machines.push(d);
    }
    if (o.take > 1) for (const m of this.machines) m.state = 'patrol';
    if (boss && o.bossHits) w.hits = Math.min(BOSS.hits - 1, o.bossHits);
    this.nextPrompt = o.nextPrompt ?? this.rng.range(PROMPT.dadEveryMin * 0.6, PROMPT.dadEveryMax * 0.6);
    this.lights = this.level.lights.map((l) => ({ ...l }));
    this.updateLights();
  }

  get washer(): Machine {
    return this.machines[0]!;
  }

  get speedMult(): number {
    return this.level.machineSpeed[this.difficulty] * (this.boostT > 0 ? PROMPT.boost : 1);
  }

  /** Passability for the sock (index ty*COLS+tx). */
  get sockPassable(): boolean[] {
    return this.sockNav.pass;
  }

  /** Can a machine (washer radius) stand on this tile or right next to it? False = a sock-only refuge. */
  machineCanReach(tx: number, ty: number): boolean {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (this.machineNav.pass[(ty + dy) * COLS + tx + dx]) return true;
    return false;
  }

  /** The sock's navigation graph (tiles and clear moves). */
  get sockGraph(): Nav {
    return this.sockNav;
  }

  emit(e: GameEvent): void {
    this.events.push(e);
  }

  sfx(id: SfxId, volume?: number, pitch?: number): void {
    this.events.push({ type: 'sfx', id, volume, pitch, x: this.sock.x });
  }

  /** Lights for this frame: torches sweep like a lighthouse. */
  private updateLights(): void {
    this.level.lights.forEach((base, i) => {
      const l = this.lights[i]!;
      if (base.kind === 'torch' && base.angle !== undefined) l.angle = base.angle + Math.sin(this.t * 0.55 + i) * 0.85;
    });
  }

  /** Is a point inside any light (lamp radius, or a torch's cone)? */
  isLit(p: Vec2): boolean {
    for (const l of this.lights) {
      const c = { x: l.x * TILE, y: l.y * TILE };
      const d = Math.hypot(p.x - c.x, p.y - c.y);
      if (d > l.radius * TILE * 0.75) continue;
      if (l.kind === 'torch' && l.angle !== undefined) {
        const a = Math.atan2(p.y - c.y, p.x - c.x);
        if (Math.abs(angleDiff(l.angle, a)) > (l.spread ?? 0.8) / 2) continue;
      }
      if (this.geo.lineOfSight(c, p) || d < TILE) return true;
    }
    return false;
  }

  /** Where the sock should go next: the key item, then the exit; or the pair. */
  goalTile(): { tx: number; ty: number } | null {
    if (this.level.goal === 'pair' || !this.grid.exit) return this.grid.pair;
    if (!this.keyTaken) {
      const key = this.items.find((i) => i.kind === 'pick' && !i.taken);
      if (key) return { tx: key.tx, ty: key.ty };
    }
    return this.grid.exit;
  }

  /** 0..1: how close the sock is to its goal by path distance (1 = there). */
  sniff(): number {
    const g = this.goalTile();
    if (!g) return 0;
    const key = `${g.tx},${g.ty}`;
    if (key !== this.goalKey || !this.goalField) {
      // goal geometry: the exit tile and a broken radiator count as open so the field reaches them
      const goalGeo = new Geometry(this.grid, true, true);
      const nav = buildNav(goalGeo, SOCK.radius, 'sock');
      nav.pass[g.ty * COLS + g.tx] = true;
      this.goalField = distanceField(nav.pass, g, undefined, nav.edges);
      this.goalKey = key;
      let mx = 1;
      for (const d of this.goalField) if (Number.isFinite(d) && d > mx) mx = d;
      this.sniffMax = mx;
    }
    const st = toTile(this.sock);
    const d = this.goalField[st.ty * COLS + st.tx];
    if (d === undefined || !Number.isFinite(d)) return 0;
    return clamp(1 - d / this.sniffMax, 0, 1);
  }

  /** Direction (radians) from the sock along the goal field's steepest descent — the Easy sniff arrow. */
  sniffAngle(): number | null {
    this.sniff();
    const f = this.goalField;
    if (!f) return null;
    const st = toTile(this.sock);
    let best = f[st.ty * COLS + st.tx] ?? Infinity, bx = 0, by = 0;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const v = f[(st.ty + dy) * COLS + st.tx + dx];
        if (v !== undefined && v < best) { best = v; bx = dx; by = dy; }
      }
    if (!bx && !by) {
      const g = this.goalTile();
      if (!g) return null;
      const c = tileCenter(g.tx, g.ty);
      return Math.atan2(c.y - this.sock.y, c.x - this.sock.x);
    }
    return Math.atan2(by, bx);
  }

  /** Make the machine catch the sock now (debug bridge). */
  forceCatch(): void {
    if (this.cleared || this.caught) return;
    this.catchSock();
  }

  /** Finish the room as if the goal were met (debug bridge). */
  forceWin(): void {
    this.cleared = true;
  }

  teleport(tx: number, ty: number): void {
    const c = tileCenter(tx, ty);
    Object.assign(this.sock, { x: c.x, y: c.y, vx: 0, vy: 0, hidden: false, stillT: 0 });
  }

  answerPrompt(a: PromptAnswer): void {
    const p = this.prompt;
    if (!p) return;
    this.prompt = null;
    if (p.mode === 'dad-says-no') {
      this.sfx('promptNo');
      this.pizzaTold = true;
      this.emit({ type: 'say', key: 'game.pizza.taken', x: this.sock.x, y: this.sock.y - 30, slice: true });
      this.emit({ type: 'unlock', id: 'no-pizza' });
      return;
    }
    this.promptsTotal++;
    if (a === 'yes') {
      this.sfx('promptYes');
      // every yes counts (yes-man), the "go faster" one too: it just also makes the washer faster
      this.promptsYes++;
      this.itemScore += SCORE.promptBonus;
      if (p.id === 'faster') {
        this.boostT = PROMPT.boostTime;
        this.emit({ type: 'say', key: 'game.prompt.faster.yes', x: this.washer.x, y: this.washer.y - 40 });
      }
    } else {
      this.sfx('promptNo');
      this.boostT = PROMPT.boostTime;
      this.emit({ type: 'say', key: a === 'timeout' ? 'game.prompt.timeout' : 'game.prompt.no', x: this.washer.x, y: this.washer.y - 40 });
    }
  }

  private catchSock(): void {
    this.caught = true;
    this.sock.caught = true;
    this.sock.hidden = false;
    this.emit({ type: 'hitstop', seconds: 0.14 });
    this.emit({ type: 'shake', amount: 14 });
    this.emit({ type: 'particles', kind: 'suds', x: this.sock.x, y: this.sock.y, count: 24, speed: 160 });
  }

  /** One fixed step. */
  /** Take the events emitted since the last drain. */
  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  step(dt: number, input: InputFrame): void {
    if (this.cleared || this.caught) return;
    // prompts: a pizza picked up during a Dad prompt waits for that prompt to be answered
    if (!this.prompt && this.pizzaQueued) this.openPizza();
    if (this.prompt) {
      const p = this.prompt;
      p.t += dt;
      if (p.mode === 'dad-says-no') {
        // the pizza gag pauses the room; the UI presses the No (fallback here)
        if (p.t >= PROMPT.pizzaAuto) this.answerPrompt('no');
        return;
      }
      if (this.promptInputFromFrame) {
        if (input.yesPressed) this.answerPrompt('yes');
        else if (input.noPressed) this.answerPrompt('no');
      }
      if (this.prompt && p.t >= p.timeout) this.answerPrompt('timeout');
    } else if (this.difficulty === 'dad') {
      this.nextPrompt -= dt;
      if (this.nextPrompt <= 0) {
        this.prompt = { id: this.rng.pick(DAD_PROMPTS), t: 0, mode: 'answer', timeout: PROMPT.timeout };
        // the next interval starts now and only runs while no prompt is open (so it counts from the answer),
        // and a take that ends with this prompt open never carries a spent timer into the next one
        this.nextPrompt = this.rng.range(PROMPT.dadEveryMin, PROMPT.dadEveryMax);
        this.sfx('prompt');
        this.emit({ type: 'duck', amount: 0.4, seconds: 1 });
      }
    }
    this.t += dt;
    this.lastStepT = dt;
    this.massageT = Math.max(0, this.massageT - dt);
    this.boostT = Math.max(0, this.boostT - dt);
    this.updateLights();
    this.stepSock(dt, input);
    this.stepMachines(dt);
    if (!this.caught) this.pickups();
    this.goalCheck();
  }

  private stepSock(dt: number, input: InputFrame): void {
    const s = this.sock;
    s.t += dt;
    s.dashCd = Math.max(0, s.dashCd - dt);
    s.graceT = Math.max(0, s.graceT - dt);
    s.slowT = Math.max(0, s.slowT - dt);
    const st = toTile(s);
    const ch = this.grid.char(st.tx, st.ty);
    const onPuddle = ch === '~';
    const tileIdx = st.ty * COLS + st.tx;
    if (tileIdx !== s.tile) {
      if (onPuddle) {
        this.sfx('slip');
        this.emit({ type: 'particles', kind: 'water', x: s.x, y: s.y + 8, count: 6 });
      }
      if (ch === 'x') {
        s.slowT = SOCK.brickSlowTime;
        this.sfx('brick', 1, 1.4);
        this.emit({ type: 'say', key: 'game.ouch', x: s.x, y: s.y - 34 });
      }
      s.tile = tileIdx;
    }
    let mx = input.move.x, my = input.move.y;
    const ml = Math.hypot(mx, my);
    if (ml > 1) { mx /= ml; my /= ml; }
    const moving = ml > 0.15;
    if (s.hidden) {
      if (moving || input.dashPressed) {
        s.hidden = false;
        s.stillT = 0;
        this.sfx('unhide');
      } else {
        s.vx = 0;
        s.vy = 0;
        return;
      }
    }
    if (input.dashPressed && s.dashCd <= 0 && s.dashT <= 0) {
      const a = moving ? Math.atan2(my, mx) : s.angle;
      s.dashT = SOCK.dashTime;
      s.dashCd = SOCK.dashCooldown;
      s.vx = Math.cos(a) * SOCK.dashSpeed;
      s.vy = Math.sin(a) * SOCK.dashSpeed;
      s.angle = a;
      this.sfx('dash');
      this.emit({ type: 'particles', kind: 'dust', x: s.x, y: s.y + 10, count: 10, angle: a + Math.PI, spread: 0.8, speed: 90 });
    }
    if (s.dashT > 0) {
      s.dashT -= dt;
      if (s.dashT <= 0) {
        s.graceT = SOCK.dashGrace;
        const v = Math.hypot(s.vx, s.vy);
        if (v > SOCK.maxSpeed) { s.vx *= SOCK.maxSpeed / v; s.vy *= SOCK.maxSpeed / v; }
      }
    } else {
      const max = SOCK.maxSpeed * (s.slowT > 0 ? SOCK.brickSlow : 1);
      const accel = onPuddle ? SOCK.puddleAccel : SOCK.accel;
      if (moving) {
        const tx = mx * max - s.vx, ty = my * max - s.vy;
        const tl = Math.hypot(tx, ty);
        const a = Math.min(tl, accel * dt);
        if (tl > 1e-6) { s.vx += (tx / tl) * a; s.vy += (ty / tl) * a; }
        s.angle = Math.atan2(my, mx);
      }
      const fr = onPuddle ? SOCK.puddleFriction : moving ? 0 : SOCK.friction;
      const k = Math.exp(-fr * dt);
      s.vx *= k;
      s.vy *= k;
    }
    // lint push from the dryer
    s.vx += s.drift.x * dt * 6;
    s.vy += s.drift.y * dt * 6;
    s.drift.x *= Math.exp(-3 * dt);
    s.drift.y *= Math.exp(-3 * dt);
    const speedBefore = Math.hypot(s.vx, s.vy);
    const res = this.geo.move(s, s.vx * dt, s.vy * dt, SOCK.radius, 'sock');
    s.x = res.x;
    s.y = res.y;
    const pl = Math.hypot(res.push.x, res.push.y);
    if (pl > 1e-6) {
      const nx = res.push.x / pl, ny = res.push.y / pl;
      const vn = s.vx * nx + s.vy * ny;
      if (vn < 0) {
        s.vx -= vn * nx;
        s.vy -= vn * ny;
        if (-vn > 200 && speedBefore > 200) this.sfx('bump', 0.6);
      }
    }
    // hiding: stopped on a hideable piece
    const speed = Math.hypot(s.vx, s.vy);
    const under = this.hideableUnder(s);
    if (under >= 0 && speed < SOCK.hideSpeed && !moving && s.dashT <= 0) {
      s.stillT += dt;
      if (s.stillT >= SOCK.hideDelay) {
        s.hidden = true;
        s.vx = 0;
        s.vy = 0;
        this.sfx('hide');
      }
    } else s.stillT = 0;
    s.lit = this.isLit(s);
  }

  /** Index of the hideable furniture the sock's centre is over, or -1. */
  hideableUnder(p: Vec2): number {
    const f = this.grid.furniture;
    for (let i = 0; i < f.length; i++) {
      if (!f[i]!.hideable) continue;
      const r = this.grid.rects[i]!;
      if (p.x > r.x + 4 && p.x < r.x + r.w - 4 && p.y > r.y + 4 && p.y < r.y + r.h - 4) return i;
    }
    return -1;
  }

  private stepMachines(dt: number): void {
    const s = this.sock;
    const world: MachineWorld = {
      geo: this.geo,
      difficulty: this.difficulty,
      speedMult: this.speedMult,
      sock: { x: s.x, y: s.y, vx: s.vx, vy: s.vy, hidden: s.hidden, lit: s.lit },
      nav: this.machineNav,
      emit: (e) => this.onMachine(e),
    };
    let scared = 0;
    for (const m of this.machines) {
      world.nav = m.boss ? this.bossNav : this.machineNav;
      world.speedMult = m.kind === 'dryer' ? (this.boostT > 0 ? PROMPT.boost : 1) : this.speedMult;
      const wake = this.levelIndex === 0 ? WASHER.wakeDelayFirstRoom : WASHER.wakeDelay;
      stepMachine(m, world, dt, { asleep: this.massageT > 0, wakeDelay: m.kind === 'dryer' ? 1 : wake });
      if (m.state === 'chase' || m.state === 'charge' || m.state === 'spin') this.seen = true;
      // suds trail
      if (m.kind === 'washer' && m.speed > 0 && Math.floor(m.t * 8) !== Math.floor((m.t - dt) * 8))
        this.emit({ type: 'particles', kind: 'suds', x: m.x, y: m.y + m.r * 0.6, count: m.boss ? 3 : 1, speed: 20 });
      if (m.state === 'asleep' && !m.broken && Math.floor(m.t * 1.2) !== Math.floor((m.t - dt) * 1.2))
        this.emit({ type: 'particles', kind: 'zzz', x: m.x + 10, y: m.y - m.r, count: 1 });
      const d = Math.hypot(m.x - s.x, m.y - s.y);
      const awake = m.state !== 'asleep' && m.state !== 'stunned' && !m.broken;
      if (awake) scared = Math.max(scared, clamp(1 - (d - m.r) / 260, 0, 1));
      const invulnerable = s.dashT > 0 || s.graceT > 0;
      if (awake && !s.hidden && !invulnerable && d < m.r + SOCK.radius - 3) {
        this.catchSock();
        break;
      }
    }
    // machines do not overlap each other
    if (this.machines.length > 1) {
      const [a, b] = this.machines as [Machine, Machine];
      const d = Math.hypot(a.x - b.x, a.y - b.y), min = a.r + b.r;
      if (d < min && d > 1e-6) {
        const k = (min - d) / 2 / d;
        const pa = this.geo.move(a, (a.x - b.x) * k, (a.y - b.y) * k, a.r, 'machine');
        const pb = this.geo.move(b, (b.x - a.x) * k, (b.y - a.y) * k, b.r, 'machine');
        a.x = pa.x; a.y = pa.y; b.x = pb.x; b.y = pb.y;
      }
    }
    s.scared = scared;
  }

  private onMachine(e: MachineEvent): void {
    const m = e.m;
    switch (e.type) {
      case 'alert':
        this.sfx('machineAlert');
        break;
      case 'wake':
        this.sfx('dryerWake');
        break;
      case 'flush':
        this.sock.hidden = false;
        this.sock.stillT = -0.6;
        this.sfx('unhide');
        this.sfx('machineAlert');
        this.emit({ type: 'say', key: 'game.flushed', x: this.sock.x, y: this.sock.y - 34 });
        break;
      case 'lose':
        this.sfx('machineLose', 0.7);
        break;
      case 'charge':
        this.sfx('machineCharge');
        break;
      case 'spin':
        this.sfx('machineSpin');
        this.emit({ type: 'particles', kind: 'suds', x: m.x, y: m.y, count: 8, speed: 120 });
        break;
      case 'thud': {
        this.sfx('machineThud');
        this.emit({ type: 'shake', amount: m.boss ? 12 : 7 });
        this.emit({ type: 'particles', kind: 'dust', x: m.x + Math.cos(m.chargeDir) * m.r, y: m.y + Math.sin(m.chargeDir) * m.r, count: 14, speed: 140 });
        if (m.boss && e.furniture === this.grid.radiator && e.furniture >= 0) this.bossHit(m);
        break;
      }
      case 'lint': {
        const side = this.rng.chance(0.5) ? 1 : -1;
        const a = e.angle + side * this.rng.range(0.4, 1.0);
        this.sock.drift.x = Math.cos(a) * DRYER.lintPush;
        this.sock.drift.y = Math.sin(a) * DRYER.lintPush;
        this.emit({ type: 'particles', kind: 'lint', x: this.sock.x, y: this.sock.y, count: 14, angle: a, spread: 0.6, speed: 120 });
        this.sfx('dryerWake', 0.5, 1.3);
        break;
      }
    }
  }

  private bossHit(m: Machine): void {
    if (m.hits >= BOSS.hits) return;
    m.hits++;
    this.emit({ type: 'particles', kind: 'steam', x: m.x, y: m.y - m.r, count: 16, speed: 60 });
    this.emit({ type: 'shake', amount: 16 });
    if (m.hits < BOSS.hits) {
      this.emit({ type: 'say', key: `game.boss.hit${m.hits}`, x: m.x, y: m.y - m.r - 20 });
      return;
    }
    // third hit: the pair is revealed
    this.pairVisible = true;
    this.sfx('door');
    if (this.difficulty === 'dad') {
      this.radiatorBroken = true;
      this.geo.set(this.doorOpen, true);
      this.sockNav = buildNav(this.geo, SOCK.radius, 'sock');
      this.machineNav = buildNav(this.geo, WASHER.radius, 'machine');
      this.bossNav = buildNav(this.geo, BOSS.radius, 'machine');
      this.emit({ type: 'say', key: 'game.boss.coverBroken', x: m.x, y: m.y - m.r - 20 });
    } else {
      m.broken = true;
      this.emit({ type: 'say', key: 'game.boss.broken', x: m.x, y: m.y - m.r - 20 });
    }
    const p = this.grid.pair;
    if (p) {
      const c = tileCenter(p.tx, p.ty);
      this.emit({ type: 'particles', kind: 'sparkle', x: c.x, y: c.y, count: 30, speed: 120 });
    }
  }

  private pickups(): void {
    const s = this.sock;
    for (const it of this.items) {
      if (it.taken) continue;
      const c = tileCenter(it.tx, it.ty);
      if (Math.hypot(c.x - s.x, c.y - s.y) > 28) continue;
      it.taken = true;
      this.sfx(PICKUP_SFX[it.kind]);
      this.emit({ type: 'particles', kind: 'sparkle', x: c.x, y: c.y, count: 12, speed: 90 });
      this.itemScore += ITEM_VALUE[it.kind];
      if (it.kind === 'pick' && this.level.goal === 'exit') {
        this.keyTaken = true;
        this.doorOpen = true;
        this.geo.set(true, this.radiatorBroken);
        this.sockNav = buildNav(this.geo, SOCK.radius, 'sock');
        const e = this.grid.exit;
        this.events.push({ type: 'sfx', id: 'door', x: e ? tileCenter(e.tx, e.ty).x : s.x });
        if (e) this.emit({ type: 'say', key: 'game.door.open', x: tileCenter(e.tx, e.ty).x, y: tileCenter(e.tx, e.ty).y });
      } else if (it.kind === 'massage') {
        this.massageT = MASSAGE[this.difficulty];
        this.massagesUsed++;
        this.emit({ type: 'unlock', id: 'no-dependencies' });
        for (const m of this.machines) if (m.kind === 'dryer') this.emit({ type: 'say', key: 'game.dryer.deps', x: m.x, y: m.y - 40 });
      } else if (it.kind === 'pizza') {
        if (this.prompt) this.pizzaQueued = true;
        else this.openPizza();
      } else if (it.kind === 'brick') {
        this.emit({ type: 'particles', kind: 'confetti', x: c.x, y: c.y, count: 6, speed: 60 });
      }
    }
  }

  private openPizza(): void {
    this.pizzaQueued = false;
    this.prompt = { id: 'pizza', t: 0, mode: 'dad-says-no', timeout: PROMPT.pizzaAuto };
    this.sfx('prompt');
    this.emit({ type: 'duck', amount: 0.5, seconds: 2 });
  }

  private goalCheck(): void {
    const s = this.sock;
    if (this.level.goal === 'pair') {
      const p = this.grid.pair;
      if (p && this.pairVisible) {
        const c = tileCenter(p.tx, p.ty);
        if (Math.hypot(c.x - s.x, c.y - s.y) < 36) this.cleared = true;
      }
      return;
    }
    const e = this.grid.exit;
    if (!e || !this.doorOpen) return;
    const c = tileCenter(e.tx, e.ty);
    if (Math.hypot(c.x - s.x, c.y - s.y) < TILE * 0.85) this.cleared = true;
  }

  /** Items collected so far (for carrying across takes). */
  takenSet(): Set<number> {
    // a queued pizza whose prompt never opened goes back on the floor for the next take
    return new Set(this.items.filter((i) => i.taken && !(i.kind === 'pizza' && this.pizzaQueued)).map((i) => i.id));
  }

  get itemsTotal(): number {
    return this.items.filter((i) => countsAsItem(i.kind)).length;
  }

  get itemsFound(): number {
    return this.items.filter((i) => countsAsItem(i.kind) && i.taken).length;
  }

  get dt(): number {
    return this.lastStepT;
  }
}
