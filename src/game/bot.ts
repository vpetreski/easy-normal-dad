// A scripted player: follows A* paths to items and the goal, hides when seen, dodges spin dashes and lures
// the boss into the radiator. Used by the headless tests (proof that every room is beatable) and as the
// in-game autopilot for the trailer (?film&autopilot=1 or =cinematic). Deterministic: it reads only the
// simulation state, never the clock or Math.random.
import type { InputFrame, Vec2 } from '../contracts';
import { COLS, TILE } from '../contracts';
import { angleDiff, angleTo } from '../engine/math';
import { tileCenter, toTile } from './grid';
import type { Machine } from './machine';
import { astar, smoothPath } from './path';
import type { Tile } from './path';
import type { Room } from './room';
import type { Run } from './run';
import { DRYER, SOCK } from './tuning';

export type BotMode = 'normal' | 'cinematic';

export const emptyInput = (): InputFrame => ({
  move: { x: 0, y: 0 }, dash: false, dashPressed: false, confirmPressed: false, backPressed: false,
  pausePressed: false, yesPressed: false, noPressed: false, upPressed: false, downPressed: false,
  leftPressed: false, rightPressed: false, anyPressed: false, tap: null, device: 'keyboard',
});

type Goal = { kind: 'item' | 'goal' | 'hide' | 'lure' | 'bait' | 'flee'; tile: Tile; px?: Vec2 };

const awake = (m: Machine): boolean => m.state !== 'asleep' && m.state !== 'stunned' && !m.broken;
const hunting = (m: Machine): boolean => m.state === 'chase' || m.state === 'charge' || m.state === 'spin';

export class Bot {
  private room: Room | null = null;
  private path: Vec2[] = [];
  private pathKey = '';
  private pathT = 0;
  private hideHold = 0;
  private stuckT = 0;
  private lastPos: Vec2 = { x: 0, y: 0 };
  private jitter = 0;
  private dashLock = 0;
  private hideCommit = 0;
  private hideGoal: Goal | null = null;
  /** Run-wide cinematic beats. */
  private caughtOnPurpose = false;
  private hidOnce = false;
  private promptSeen = 0;
  goal: Goal | null = null;

  constructor(readonly mode: BotMode = 'normal') {}

  /** Input for a whole run (no input outside play). */
  frame(run: Run): InputFrame {
    if (run.phase !== 'play') return emptyInput();
    if (run.catches > 0) this.caughtOnPurpose = true;
    return this.frameRoom(run.room, run.catches);
  }

  /** Input for one room step. */
  frameRoom(room: Room, catches = 0): InputFrame {
    const inp = emptyInput();
    if (room !== this.room) {
      this.room = room;
      this.path = [];
      this.pathKey = '';
      this.hideHold = 0;
      this.stuckT = 0;
      this.dashLock = 0;
      this.hideCommit = 0;
      this.hideGoal = null;
      this.lastPos = { x: room.sock.x, y: room.sock.y };
    }
    const dt = room.dt || 1 / 60;
    const s = room.sock;
    if (s.hidden) this.hidOnce = true;
    if (catches > 0) this.caughtOnPurpose = true;
    // permission prompts: answer yes after a human-ish beat
    if (room.prompt && room.prompt.mode === 'answer') {
      this.promptSeen += dt;
      if (this.promptSeen > 0.6) inp.yesPressed = true;
    } else this.promptSeen = 0;
    this.dashLock = Math.max(0, this.dashLock - dt);
    this.hideCommit = Math.max(0, this.hideCommit - dt);

    const machines = room.machines.filter(awake);
    const nearest = machines.reduce<{ m: Machine | null; d: number }>((a, m) => {
      const d = Math.hypot(m.x - s.x, m.y - s.y);
      return d < a.d ? { m, d } : a;
    }, { m: null, d: Infinity });

    // 1. dodge: hold still through the telegraph, dash sideways once the spin is locked on us
    const baiting = this.mode === 'cinematic' && !this.caughtOnPurpose && room.levelIndex === 0;
    if (!baiting && !s.hidden) for (const m of machines) {
      const d = Math.hypot(m.x - s.x, m.y - s.y);
      const ready = s.dashCd <= 0 && this.dashLock <= 0;
      if (m.state === 'spin') {
        const along = Math.abs(angleDiff(m.chargeDir, angleTo(m, s)));
        const miss = Math.sin(along) * d;
        if (Math.cos(along) > 0 && miss < m.r + SOCK.radius + 10 && d < 340) {
          const dir = this.sideStep(room, m);
          inp.move = { x: Math.cos(dir), y: Math.sin(dir) };
          if (ready) {
            inp.dashPressed = inp.dash = true;
            this.dashLock = 0.3;
          }
          return inp;
        }
      } else if (m.state === 'charge' && d < 440) {
        if (s.dashCd > 0.5) {
          const dir = this.sideStep(room, m);
          inp.move = { x: Math.cos(dir), y: Math.sin(dir) };
        }
        return inp; // hold still: the machine locks on where we stand, then we dash
      } else if (hunting(m) && d < m.r + SOCK.radius + 40 && ready) {
        const dir = this.sideStep(room, m);
        inp.move = { x: Math.cos(dir), y: Math.sin(dir) };
        inp.dashPressed = inp.dash = true;
        this.dashLock = 0.3;
        return inp;
      }
    }

    // 2. pick a goal
    const goal = this.chooseGoal(room, nearest.m, nearest.d);
    this.goal = goal;
    if (!goal) return inp;
    if (goal.kind === 'hide') {
      const under = room.hideableUnder(s) >= 0;
      if (under && this.insideGoalRect(room, goal)) {
        this.hideHold += dt;
        return inp; // stop: slide under
      }
    } else this.hideHold = 0;

    // 3. follow the path
    const dest = goal.px ?? tileCenter(goal.tile.tx, goal.tile.ty);
    const key = `${goal.kind}:${goal.tile.tx},${goal.tile.ty}`;
    this.pathT -= dt;
    if (key !== this.pathKey || this.pathT <= 0 || !this.path.length) {
      this.pathKey = key;
      this.pathT = 0.3;
      this.path = this.plan(room, goal.tile, dest);
    }
    while (this.path.length > 1 && Math.hypot(this.path[0]!.x - s.x, this.path[0]!.y - s.y) < 12) this.path.shift();
    const next = this.path[0] ?? dest;
    let dx = next.x - s.x, dy = next.y - s.y;
    const dl = Math.hypot(dx, dy);
    if (dl < 4 && (goal.kind === 'lure' || goal.kind === 'hide')) return inp;
    if (dl > 1e-6) { dx /= dl; dy /= dl; }
    // stuck: nudge sideways for a moment
    this.stuckT += dt;
    if (this.stuckT > 0.8) {
      if (Math.hypot(s.x - this.lastPos.x, s.y - this.lastPos.y) < 8 && dl > 10) {
        this.jitter = 0.5;
        this.path = [];
      }
      this.stuckT = 0;
      this.lastPos = { x: s.x, y: s.y };
    }
    if (this.jitter > 0) {
      this.jitter -= dt;
      const a = Math.atan2(dy, dx) + Math.PI / 2;
      dx = dx * 0.4 + Math.cos(a) * 0.9;
      dy = dy * 0.4 + Math.sin(a) * 0.9;
    }
    // slow down onto a precise spot
    const scale = (goal.kind === 'lure' || goal.kind === 'hide') && dl < 30 ? Math.max(0.25, dl / 30) : 1;
    inp.move = { x: dx * scale, y: dy * scale };
    // cinematic: a showy dash past a machine at close range when the coast ahead is clear
    if (this.mode === 'cinematic' && nearest.m && nearest.d < 170 && nearest.d > 90 && s.dashCd <= 0 && nearest.m.state === 'chase' && this.caughtOnPurpose) {
      // only when the dash carries us past it, never into it
      const toM = { x: (nearest.m.x - s.x) / nearest.d, y: (nearest.m.y - s.y) / nearest.d };
      const ml = Math.hypot(inp.move.x, inp.move.y) || 1;
      const dot = (inp.move.x * toM.x + inp.move.y * toM.y) / ml;
      const ahead = { x: s.x + (inp.move.x / ml) * 115, y: s.y + (inp.move.y / ml) * 115 };
      const miss = Math.hypot(ahead.x - nearest.m.x, ahead.y - nearest.m.y);
      if (dot < 0.5 && miss > nearest.m.r + SOCK.radius + 30 && room.geo.clearPath(s, ahead, SOCK.radius, 'sock')) inp.dashPressed = inp.dash = true;
    }
    return inp;
  }

  private insideGoalRect(room: Room, goal: Goal): boolean {
    const i = room.hideableUnder(room.sock);
    if (i < 0) return false;
    const f = room.grid.furniture[i]!;
    return goal.tile.tx >= f.x && goal.tile.tx < f.x + f.w && goal.tile.ty >= f.y && goal.tile.ty < f.y + f.h;
  }

  /** Perpendicular escape direction from a machine's line of attack, toward the side with more room. */
  private sideStep(room: Room, m: Machine): number {
    const s = room.sock;
    const a = m.state === 'spin' ? m.chargeDir : angleTo(m, s);
    let best = a + Math.PI / 2, bestScore = -Infinity;
    for (const side of [1, -1]) {
      for (const tilt of [0, 0.35, -0.35]) {
        const dir = a + side * (Math.PI / 2 + tilt);
        let free = 0;
        for (let k = 1; k <= 5; k++) {
          if (room.geo.circleFree(s.x + Math.cos(dir) * k * 24, s.y + Math.sin(dir) * k * 24, SOCK.radius, 'sock')) free++;
          else break;
        }
        const score = free * 10 - Math.abs(tilt) * 4 + (tilt === 0 ? 1 : 0);
        if (score > bestScore) { bestScore = score; best = dir; }
      }
    }
    return best;
  }

  private plan(room: Room, t: Tile, dest: Vec2): Vec2[] {
    const s = room.sock;
    const nav = room.sockGraph;
    const pass = nav.pass.slice();
    pass[t.ty * COLS + t.tx] = true;
    const danger = room.machines.filter(awake);
    const cost = (tx: number, ty: number): number => {
      const c = room.grid.char(tx, ty);
      let k = c === '~' ? 2 : c === 'x' ? 4 : 0;
      const p = tileCenter(tx, ty);
      for (const m of danger) {
        const d = Math.hypot(p.x - m.x, p.y - m.y);
        if (d < 150) k += (150 - d) / 12;
      }
      return k;
    };
    const tiles = astar(pass, toTile(s), t, cost, nav.edges);
    if (!tiles) return [dest];
    const pts = smoothPath(room.geo, tiles, s, SOCK.radius - 1, 'sock');
    if (pts.length) pts[pts.length - 1] = dest;
    else pts.push(dest);
    return pts;
  }

  private pathLen(room: Room, t: Tile): number {
    const nav = room.sockGraph;
    const pass = nav.pass.slice();
    pass[t.ty * COLS + t.tx] = true;
    const p = astar(pass, toTile(room.sock), t, undefined, nav.edges);
    return p ? p.length : Infinity;
  }

  private chooseGoal(room: Room, threat: Machine | null, threatD: number): Goal | null {
    const s = room.sock;
    const cine = this.mode === 'cinematic';
    // cinematic beat: in room 1, walk into the washer once so the scream and the clapperboard happen
    if (cine && room.levelIndex === 0 && !this.caughtOnPurpose && room.itemsFound >= 2) {
      const w = room.washer;
      return { kind: 'bait', tile: toTile(w), px: { x: w.x, y: w.y } };
    }
    // boss room before the reveal: lure it into the radiator
    if (room.level.boss && !room.pairVisible && room.grid.radiator >= 0) {
      const boss = room.washer;
      const r = room.grid.rects[room.grid.radiator]!;
      const rc = { x: r.x + r.w / 2, y: r.y };
      const bossToRad = Math.hypot(boss.x - rc.x, boss.y - rc.y);
      if (bossToRad < 230) {
        // it is at the radiator: back off up the room on the far side so it has to come out again
        const side = boss.x < rc.x ? 1 : -1;
        const px = { x: rc.x + side * 260, y: rc.y - 300 };
        const t = toTile(px);
        if (room.sockPassable[t.ty * COLS + t.tx]) return { kind: 'flee', tile: t, px };
      }
      if (!hunting(boss) && boss.state !== 'idle') {
        // it lost us: show ourselves in front of it, then lead it back
        for (const k of [220, 160, 110]) {
          const px = { x: boss.x + Math.cos(boss.angle) * k, y: boss.y + Math.sin(boss.angle) * k };
          const t = toTile(px);
          if (t.tx > 0 && t.ty > 0 && t.tx < COLS - 1 && t.ty < 13 && room.sockPassable[t.ty * COLS + t.tx]) return { kind: 'bait', tile: t, px };
        }
      }
      const bd = Math.hypot(boss.x - s.x, boss.y - s.y);
      if (boss.state === 'chase' && bd < 210) {
        const f = this.fleePoint(room, boss);
        if (f) return f;
      }
      const away = Math.atan2(boss.y - rc.y, boss.x - rc.x);
      const inCone = away < -0.6 && away > -Math.PI + 0.6;
      // boss low on one side: draw it up the middle of the room first; boss above: stand right in front of the
      // radiator, between it and the boss, so its charge ends in the radiator
      const px = inCone
        ? { x: rc.x + Math.cos(away) * 70, y: rc.y + Math.sin(away) * 70 - 6 }
        : { x: rc.x, y: rc.y - 290 };
      const t = toTile(px);
      if (room.sockPassable[t.ty * COLS + t.tx]) {
        // dodge the dryer if it gets close while we wait
        const dryer = room.machines.find((m) => m.kind === 'dryer' && awake(m));
        if (!dryer || Math.hypot(dryer.x - s.x, dryer.y - s.y) > 110) return { kind: 'lure', tile: t, px };
      }
    }
    // seen (or about to be): hide
    const st0 = toTile(s);
    const refuge = !room.machineCanReach(st0.tx, st0.ty);
    const shouldHide = threat && !room.level.boss && !refuge && (
      (hunting(threat) && threatD < 380) ||
      (threat.state === 'search' && threatD < 220) ||
      (cine && !this.hidOnce && this.caughtOnPurpose && threatD < 300)
    );
    const hidden = s.hidden;
    if (hidden) {
      // stay under while anything is hunting or searching nearby
      const busy = room.machines.some((m) => awake(m) && (hunting(m) || m.state === 'search') && Math.hypot(m.x - s.x, m.y - s.y) < 520);
      const close = room.machines.some((m) => awake(m) && Math.hypot(m.x - s.x, m.y - s.y) < (m.kind === 'dryer' ? DRYER.hearing + 30 : 150));
      if (busy || close) {
        const t = toTile(s);
        return { kind: 'hide', tile: t, px: { x: s.x, y: s.y } };
      }
    }
    // once committed to a hiding place, keep going for it for a moment (no dithering in the open)
    if (this.hideCommit > 0 && this.hideGoal && !hidden && threat && (hunting(threat) || threat.state === 'search')) return this.hideGoal;
    if (shouldHide) {
      const spot = this.bestHide(room, threat);
      if (spot) {
        this.hideGoal = spot;
        this.hideCommit = 1.6;
        return spot;
      }
      // nowhere to hide: grab the massage if it is close
      const m = room.items.find((i) => !i.taken && i.kind === 'massage');
      if (m && this.pathLen(room, m) < 10) return { kind: 'item', tile: { tx: m.tx, ty: m.ty } };
    }
    // objectives: items (nearest by path, away from machines), then the goal
    const wanted = room.items.filter((i) => !i.taken && (i.kind !== 'pizza' || (cine && !room.pizzaTold)));
    let best: Goal | null = null, bestScore = Infinity;
    for (const it of wanted) {
      const len = this.pathLen(room, it);
      if (!Number.isFinite(len)) continue;
      const c = tileCenter(it.tx, it.ty);
      let risk = 0;
      for (const m of room.machines) if (awake(m)) {
        const d = Math.hypot(c.x - m.x, c.y - m.y);
        if (d < 200) risk += (200 - d) / 10;
      }
      let score = len + risk;
      if (cine && it.kind === 'pizza') score -= 30;
      if (cine && it.kind === 'massage' && threat && threatD < 400) score -= 20;
      if (score < bestScore) { bestScore = score; best = { kind: 'item', tile: { tx: it.tx, ty: it.ty } }; }
    }
    if (best) return best;
    const g = room.goalTile();
    if (!g) return null;
    if (room.level.goal === 'exit' && !room.doorOpen) return null;
    return { kind: 'goal', tile: g };
  }

  /** A nearby open spot, in a straight clear line, as far from the machine as possible. */
  private fleePoint(room: Room, m: Machine): Goal | null {
    const s = room.sock;
    const st = toTile(s);
    let best: Goal | null = null, bestScore = -Infinity;
    for (let dy = -4; dy <= 4; dy++)
      for (let dx = -4; dx <= 4; dx++) {
        const tx = st.tx + dx, ty = st.ty + dy;
        if (tx < 1 || ty < 1 || tx > COLS - 2 || ty > 12 || !room.sockPassable[ty * COLS + tx]) continue;
        const c = tileCenter(tx, ty);
        if (!room.geo.clearPath(s, c, SOCK.radius, 'sock')) continue;
        const dm = Math.hypot(c.x - m.x, c.y - m.y);
        // moving toward the machine is the worst idea
        const toward = (c.x - s.x) * (m.x - s.x) + (c.y - s.y) * (m.y - s.y) > 0 ? 200 : 0;
        const score = Math.min(dm, 420) - toward - Math.hypot(dx, dy) * 6;
        if (score > bestScore) { bestScore = score; best = { kind: 'flee', tile: { tx, ty } }; }
      }
    return best;
  }

  /** The hideable spot that is closest for us and farther for the machine. */
  private bestHide(room: Room, threat: Machine): Goal | null {
    const s = room.sock;
    let best: Goal | null = null, bestScore = Infinity;
    room.grid.furniture.forEach((f) => {
      if (!f.hideable) return;
      for (let y = f.y; y < f.y + f.h; y++)
        for (let x = f.x; x < f.x + f.w; x++) {
          const len = this.pathLen(room, { tx: x, ty: y });
          if (!Number.isFinite(len) || len > 16) continue;
          const c = tileCenter(x, y);
          const dm = Math.hypot(c.x - threat.x, c.y - threat.y) / TILE;
          const ds = Math.hypot(c.x - s.x, c.y - s.y) / TILE;
          const score = len * 1.2 - Math.min(dm, 8) * 0.8 + (dm < ds ? 6 : 0);
          if (score < bestScore) { bestScore = score; best = { kind: 'hide', tile: { tx: x, ty: y } }; }
        }
    });
    return best;
  }
}
