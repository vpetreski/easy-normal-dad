// The washer FSM (idle → patrol → chase → search → charge → spin → stunned; asleep under massage), the dryer
// (Dad, rooms 2–5: slower, hears in 360°, blows lint) and the boss (room 5). Pure simulation, no drawing.
import type { Difficulty, MachineState, Vec2 } from '../contracts';
import { TILE } from '../contracts';
import { angleDiff, angleTo, clamp } from '../engine/math';
import type { Rng } from '../engine/rng';
import type { Geometry } from './grid';
import { tileCenter, toTile } from './grid';
import { astar, distanceField, smoothPath } from './path';
import type { Nav, Tile } from './path';
import { BOSS, DRYER, WASHER } from './tuning';

export interface Machine {
  kind: 'washer' | 'dryer';
  boss: boolean;
  x: number;
  y: number;
  angle: number;
  r: number;
  state: MachineState;
  stateT: number;
  t: number;
  rage: number;
  /** Boss only: radiator hits taken (0..3). */
  hits: number;
  path: Vec2[];
  pathT: number;
  pathGoal: Vec2 | null;
  patrol: Vec2[];
  patrolI: number;
  patrolWait: number;
  lastSeen: Vec2 | null;
  lostT: number;
  chargeCd: number;
  chargeDir: number;
  sweepBase: number;
  sweeping: boolean;
  sees: boolean;
  lintT: number;
  /** Set for the step in which the machine thudded; index of the furniture it hit (-1 wall). */
  thud: number | null;
  /** Boss on Easy/Normal after the third hit: out of order for good. */
  broken: boolean;
  speed: number;
  stuckT: number;
}

/** What a machine knows about the world each step (supplied by the room). */
export interface MachineWorld {
  geo: Geometry;
  difficulty: Difficulty;
  speedMult: number;
  sock: { x: number; y: number; vx: number; vy: number; hidden: boolean; lit: boolean };
  nav: Nav;
  emit(e: MachineEvent): void;
}

export type MachineEvent =
  | { type: 'alert'; m: Machine }
  | { type: 'lose'; m: Machine }
  | { type: 'charge'; m: Machine }
  | { type: 'spin'; m: Machine }
  | { type: 'thud'; m: Machine; furniture: number }
  | { type: 'lint'; m: Machine; angle: number }
  | { type: 'wake'; m: Machine }
  | { type: 'flush'; m: Machine };

/** Dad: how close (beyond its radius) a searching machine must get to sniff out a hidden sock. */
export const DAD_SNIFF = 46;

export function createMachine(kind: 'washer' | 'dryer', at: Vec2, boss: boolean): Machine {
  return {
    kind, boss, x: at.x, y: at.y, angle: Math.PI / 2,
    r: boss ? BOSS.radius : kind === 'dryer' ? DRYER.radius : WASHER.radius,
    state: 'idle', stateT: 0, t: 0, rage: boss ? 0.5 : 0.2, hits: 0,
    path: [], pathT: 0, pathGoal: null, patrol: [], patrolI: 0, patrolWait: 0,
    lastSeen: null, lostT: 0, chargeCd: 1.5, chargeDir: 0, sweepBase: 0, sweeping: false, sees: false, lintT: DRYER.lintEvery,
    thud: null, broken: false, speed: 0, stuckT: 0,
  };
}

/**
 * Patrol waypoints: farthest-point sampling over the tiles this machine can stand on, seeded, then ordered as a
 * loop by nearest neighbour. Deterministic for a given Rng state.
 */
export function makePatrol(nav: Nav, from: Tile, rng: Rng, count = 5): Vec2[] {
  const pass = nav.pass;
  const tiles: Tile[] = [];
  for (let i = 0; i < pass.length; i++) if (pass[i]) tiles.push({ tx: i % 26, ty: Math.floor(i / 26) });
  if (!tiles.length) return [];
  const field = distanceField(pass, from, undefined, nav.edges);
  const reach = (t: Tile) => Number.isFinite(field[t.ty * 26 + t.tx]!);
  const pts: Tile[] = [from];
  for (let k = 0; k < count; k++) {
    const scored = tiles
      .map((t) => ({ t, d: Math.min(...pts.map((p) => Math.hypot(p.tx - t.tx, p.ty - t.ty))) }))
      .sort((a, b) => b.d - a.d)
      .slice(0, 6);
    let chosen: Tile | null = null;
    for (let tries = 0; tries < 6 && !chosen; tries++) {
      const c = scored[Math.floor(rng.next() * scored.length)]!.t;
      if (reach(c)) chosen = c;
    }
    if (!chosen) break;
    pts.push(chosen);
  }
  // nearest-neighbour loop starting at the start tile
  const order: Tile[] = [pts.shift()!];
  while (pts.length) {
    const last = order[order.length - 1]!;
    let bi = 0, bd = Infinity;
    pts.forEach((p, i) => {
      const d = Math.hypot(p.tx - last.tx, p.ty - last.ty);
      if (d < bd) { bd = d; bi = i; }
    });
    order.push(pts.splice(bi, 1)[0]!);
  }
  return order.slice(1).concat(order[0]!).map((t) => tileCenter(t.tx, t.ty));
}

export function visionOf(m: Machine, d: Difficulty): { range: number; fov: number } {
  if (m.kind === 'dryer') return { range: DRYER.hearing, fov: Math.PI * 2 };
  const v = WASHER.vision[d];
  // the boss is at full rage and remembers: it sees all around, farther (pillars and hiding still work)
  if (m.boss) return { range: 520, fov: Math.PI * 2 };
  return v;
}

/** Can this machine perceive the sock right now? Cone + range (doubled when the sock is lit) + line of sight. */
export function perceives(m: Machine, w: MachineWorld): boolean {
  const s = w.sock;
  if (s.hidden) return false;
  if (m.state === 'asleep' || m.state === 'stunned' || m.broken) return false;
  const d = Math.hypot(s.x - m.x, s.y - m.y);
  if (m.kind === 'dryer') {
    const moving = Math.hypot(s.vx, s.vy) > DRYER.hearSpeed;
    if (d < DRYER.hearing && moving) return true;
    return d < DRYER.hearing * 0.6 && w.geo.lineOfSight(m, s);
  }
  const v = visionOf(m, w.difficulty);
  const range = v.range * (s.lit ? 2 : 1);
  if (d > range) return false;
  // very close: the machine feels you even outside the cone
  if (d > m.r + 40 && Math.abs(angleDiff(m.angle, angleTo(m, s))) > v.fov / 2) return false;
  return w.geo.lineOfSight(m, s);
}

function enter(m: Machine, s: MachineState): void {
  m.state = s;
  m.stateT = 0;
  m.path = [];
  m.pathGoal = null;
  m.sweeping = false;
}

function turnToward(m: Machine, target: number, rate: number, dt: number): void {
  const d = angleDiff(m.angle, target);
  m.angle += clamp(d, -rate * dt, rate * dt);
}

/** Nearest tile to `t` that this machine can stand on and actually reach from `from` (rings outward). */
function nearestReachable(nav: Nav, from: Tile, t: Tile): Tile | null {
  const field = distanceField(nav.pass, from, undefined, nav.edges);
  const ok = (x: number, y: number) => x >= 0 && y >= 0 && x < 26 && y < 14 && Number.isFinite(field[y * 26 + x]!);
  if (ok(t.tx, t.ty)) return t;
  for (let r = 1; r < 9; r++) {
    let best: Tile | null = null, bd = Infinity;
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = t.tx + dx, y = t.ty + dy;
        if (!ok(x, y)) continue;
        const d = Math.hypot(dx, dy) * 4 + field[y * 26 + x]! * 0.01;
        if (d < bd) { bd = d; best = { tx: x, ty: y }; }
      }
    if (best) return best;
  }
  return null;
}

/** Walk toward `goal` along an A* path (re-planned when stale). Returns true when there. */
function travel(m: Machine, w: MachineWorld, goal: Vec2, speed: number, dt: number, repath = 0.35): boolean {
  const dGoal = Math.hypot(goal.x - m.x, goal.y - m.y);
  if (dGoal < 8) return true;
  m.pathT -= dt;
  const stale = !m.pathGoal || Math.hypot(m.pathGoal.x - goal.x, m.pathGoal.y - goal.y) > TILE * 0.75 || m.pathT <= 0;
  if (stale) {
    m.pathGoal = { ...goal };
    m.pathT = repath;
    if (w.geo.clearPath(m, goal, m.r + 0.5, 'machine')) m.path = [goal];
    else {
      const gt = nearestReachable(w.nav, toTile(m), toTile(goal));
      const tiles = gt ? astar(w.nav.pass, toTile(m), gt, undefined, w.nav.edges) : null;
      m.path = tiles ? smoothPath(w.geo, tiles, m, m.r + 0.5, 'machine') : [];
      if (tiles && gt && (gt.tx !== toTile(goal).tx || gt.ty !== toTile(goal).ty)) m.path.push(goal);
    }
  }
  while (m.path.length && Math.hypot(m.path[0]!.x - m.x, m.path[0]!.y - m.y) < 10) m.path.shift();
  const next = m.path[0] ?? (m.pathGoal ? goal : undefined);
  if (!next) return dGoal < TILE * 0.6;
  const want = angleTo(m, next);
  turnToward(m, want, WASHER.turnRate * (m.state === 'chase' ? 1.6 : 1), dt);
  const align = Math.max(0, Math.cos(angleDiff(m.angle, want)));
  const v = speed * (0.35 + 0.65 * align);
  const step = Math.min(v * dt, Math.hypot(next.x - m.x, next.y - m.y));
  const res = w.geo.move(m, Math.cos(want) * step, Math.sin(want) * step, m.r, 'machine');
  const moved = Math.hypot(res.x - m.x, res.y - m.y);
  m.x = res.x;
  m.y = res.y;
  m.speed = v;
  // wedged on a corner: step back to the middle of a tile it can stand on, then re-plan
  m.stuckT = moved < step * 0.3 ? m.stuckT + dt : Math.max(0, m.stuckT - dt);
  if (m.stuckT > 0.35) {
    m.stuckT = 0;
    const here = toTile(m);
    let best: Vec2 | null = null, bd = Infinity;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        if (!w.nav.pass[(here.ty + dy) * 26 + here.tx + dx]) continue;
        const p = w.geo.fitInTile(here.tx + dx, here.ty + dy, m.r, 'machine');
        if (!p) continue;
        const d = Math.hypot(p.x - next.x, p.y - next.y) + Math.hypot(p.x - m.x, p.y - m.y) * 0.5;
        if (d < bd && Math.hypot(p.x - m.x, p.y - m.y) > 4) { bd = d; best = p; }
      }
    if (best) {
      m.path = [best];
      m.pathT = 0.6;
    }
  }
  return false;
}

/** Advance one machine by dt. */
export function stepMachine(m: Machine, w: MachineWorld, dt: number, opts: { asleep: boolean; wakeDelay: number }): void {
  m.t += dt;
  m.stateT += dt;
  m.thud = null;
  m.speed = 0;
  m.chargeCd = Math.max(0, m.chargeCd - dt);
  const s = w.sock;
  const dad = w.difficulty === 'dad';
  const mult = w.speedMult * (m.boss ? 1 + BOSS.rageSpeed * m.hits : 1);
  const base = m.kind === 'dryer' ? { patrol: DRYER.speed * 0.8, chase: DRYER.speed } : { patrol: WASHER.patrol, chase: WASHER.chase };

  if (m.broken) {
    if (m.state !== 'asleep') enter(m, 'asleep');
    return;
  }
  if (m.kind === 'washer' && opts.asleep) {
    if (m.state !== 'asleep') enter(m, 'asleep');
    m.sees = false;
    return;
  }
  if (m.state === 'asleep') enter(m, 'patrol');

  const sees = perceives(m, w);
  m.sees = sees;
  if (sees) {
    m.lastSeen = { x: s.x, y: s.y };
    m.lostT = 0;
  }
  const dist = Math.hypot(s.x - m.x, s.y - m.y);
  const toChase = () => {
    enter(m, 'chase');
    w.emit({ type: m.kind === 'dryer' ? 'wake' : 'alert', m });
  };

  switch (m.state) {
    case 'idle': {
      m.angle += Math.sin(m.t * 1.3) * 0.2 * dt;
      if (m.stateT > opts.wakeDelay) enter(m, 'patrol');
      else if (sees && dist < 140) toChase();
      break;
    }
    case 'patrol': {
      if (sees) { toChase(); break; }
      if (!m.patrol.length) break;
      if (m.patrolWait > 0) {
        m.patrolWait -= dt;
        m.angle += Math.sin(m.t * 2.1) * 1.4 * dt;
        break;
      }
      const wp = m.patrol[m.patrolI % m.patrol.length]!;
      if (travel(m, w, wp, base.patrol * mult, dt, 0.8)) {
        m.patrolI = (m.patrolI + 1) % m.patrol.length;
        m.patrolWait = 0.7;
        m.path = [];
        m.pathGoal = null;
      }
      break;
    }
    case 'chase': {
      if (!sees) {
        m.lostT += dt;
        if (m.lostT > WASHER.loseGrace * (dad ? 1.7 : 1)) { enter(m, 'search'); break; }
      }
      const goal = m.lastSeen ?? { x: s.x, y: s.y };
      // the dryer, when it hears you, simply follows the noise
      travel(m, w, sees ? { x: s.x, y: s.y } : goal, base.chase * mult, dt, 0.3);
      if (m.kind === 'dryer') {
        m.lintT -= dt;
        if (m.lintT <= 0 && dist < DRYER.lintRange && sees) {
          m.lintT = DRYER.lintEvery;
          w.emit({ type: 'lint', m, angle: angleTo(m, s) });
        }
        break;
      }
      if (sees && m.chargeCd <= 0 && dist < WASHER.chargeRange * (m.boss ? 1.4 : 1) && dist > m.r + 20 &&
          w.geo.clearPath(m, s, m.r * 0.8, 'machine')) {
        enter(m, 'charge');
        w.emit({ type: 'charge', m });
      }
      break;
    }
    case 'search': {
      if (sees) { toChase(); break; }
      // Dad: a searching machine that bumps into your hiding place sniffs you out
      if (dad && s.hidden && dist < m.r + DAD_SNIFF) {
        m.lastSeen = { x: s.x, y: s.y };
        enter(m, 'chase');
        w.emit({ type: 'flush', m });
        break;
      }
      if (!m.sweeping) {
        const goal = m.lastSeen;
        const arrived = !goal || travel(m, w, goal, base.patrol * mult * 1.25, dt, 0.5) || m.stateT > 5.5;
        if (arrived) {
          m.sweeping = true;
          m.stateT = 0;
          m.sweepBase = m.angle;
        }
        break;
      }
      // the sweep: look left and right like a lighthouse
      const sweep = WASHER.sweepTime * (dad ? 1.6 : 1);
      m.angle = m.sweepBase + Math.sin((m.stateT * Math.PI * 2) / sweep) * 1.5;
      if (m.stateT > sweep) {
        enter(m, 'patrol');
        m.lastSeen = null;
        w.emit({ type: 'lose', m });
      }
      break;
    }
    case 'charge': {
      const tele = WASHER.telegraph[w.difficulty] * (m.boss ? 1 - BOSS.rageTelegraph * m.hits : 1);
      if (sees) turnToward(m, angleTo(m, s), WASHER.turnRate * 1.4, dt);
      if (m.stateT >= tele) {
        m.chargeDir = m.angle;
        enter(m, 'spin');
        w.emit({ type: 'spin', m });
      }
      break;
    }
    case 'spin': {
      const v = WASHER.spinSpeed * (dad ? 1.08 : 1) * (m.boss ? 1 + 0.08 * m.hits : 1);
      const dx = Math.cos(m.chargeDir) * v * dt, dy = Math.sin(m.chargeDir) * v * dt;
      const res = w.geo.move(m, dx, dy, m.r, 'machine');
      m.x = res.x;
      m.y = res.y;
      m.speed = v;
      const into = -(res.push.x * Math.cos(m.chargeDir) + res.push.y * Math.sin(m.chargeDir));
      if (into > v * dt * 0.45) {
        // thud: which piece did we hit hardest? (prefer furniture over walls for the boss radiator)
        const f = res.hits.find((h) => h >= 0) ?? -1;
        m.thud = f;
        enter(m, 'stunned');
        m.chargeCd = WASHER.chargeCooldown;
        w.emit({ type: 'thud', m, furniture: f });
        break;
      }
      if (m.stateT >= WASHER.spinTime) {
        m.chargeCd = WASHER.chargeCooldown;
        if (sees) enter(m, 'chase');
        else enter(m, 'search');
      }
      break;
    }
    case 'stunned': {
      if (m.stateT >= WASHER.stunned * (m.boss && m.hits >= BOSS.hits ? 2 : 1)) {
        if (perceivesIgnoringState(m, w)) enter(m, 'chase');
        else enter(m, m.lastSeen ? 'search' : 'patrol');
      }
      break;
    }
    default:
      break;
  }
  if (m.kind === 'washer') m.rage = clamp((m.boss ? 0.45 + 0.18 * m.hits : 0.15) + (m.state === 'chase' ? 0.25 : m.state === 'charge' || m.state === 'spin' ? 0.5 : 0), 0, 1);
  else m.rage = m.state === 'chase' ? 0.6 : 0.2;
}

function perceivesIgnoringState(m: Machine, w: MachineWorld): boolean {
  const st = m.state;
  m.state = 'patrol';
  const r = perceives(m, w);
  m.state = st;
  return r;
}
