// A run: five rooms in order, four takes each, the clapperboard flow, score and achievements.
// Pure simulation (no drawing, no audio): the scene reads `phase` and `events`.
import type { AchievementId, Difficulty, InputFrame, LevelDef, Progress, RunResult, Take } from '../contracts';
import type { GameEvent } from './room';
import { Room } from './room';
import { PHASE, SCORE, TAKES } from './tuning';

export type RunPhase = 'intro' | 'play' | 'caught' | 'clapper' | 'wrap' | 'clear' | 'reunion' | 'lost' | 'done';

export interface RunOptions {
  levels: LevelDef[];
  difficulty: Difficulty;
  levelIndex?: number;
  seed?: number;
}

export interface RoomRecord {
  levelIndex: number;
  time: number;
  take: Take;
  score: number;
  itemsFound: number;
  itemsTotal: number;
  seen: boolean;
}

/** Seed for a room attempt: stable per run seed, level and take. */
export const roomSeed = (seed: number, levelIndex: number, take: number, wraps: number): number =>
  (Math.imul(seed ^ 0x9e3779b9, 31) + levelIndex * 7919 + take * 104729 + wraps * 1299709) >>> 0;

export class Run {
  readonly levels: LevelDef[];
  readonly difficulty: Difficulty;
  readonly seed: number;
  readonly startLevel: number;
  levelIndex: number;
  room: Room;
  phase: RunPhase = 'intro';
  phaseT = 0;
  take: Take = 1;
  /** Play time of the whole run (intro/clapper/transitions excluded). */
  time = 0;
  /** Play time of the current room across its takes. */
  roomTime = 0;
  score = 0;
  catches = 0;
  takesUsed = 0;
  promptsAnswered = 0;
  promptsShown = 0;
  rooms: RoomRecord[] = [];
  events: GameEvent[] = [];
  unlocked: AchievementId[] = [];
  /** The clapper sticks snapped this step (the scene plays 'clapper'). */
  snapped = false;
  private wraps = 0;
  private roomSeen = false;
  private winRequested = false;
  private carried = new Set<number>();
  /** Events raised between steps (a pause-menu restart) are delivered with the next step. */
  private pending: GameEvent[] = [];

  constructor(o: RunOptions) {
    this.levels = o.levels;
    this.difficulty = o.difficulty;
    this.seed = o.seed ?? 1;
    this.levelIndex = this.startLevel = Math.max(0, Math.min(o.levels.length - 1, o.levelIndex ?? 0));
    this.room = this.makeRoom();
  }

  get level(): LevelDef {
    return this.levels[this.levelIndex]!;
  }

  get isFinalLevel(): boolean {
    return this.levelIndex === this.levels.length - 1;
  }

  /** Total of the par times of the levels played in this run (for speed-sock). */
  get parTotal(): number {
    return this.levels.slice(this.startLevel).reduce((a, l) => a + l.par, 0);
  }

  get itemsFound(): number {
    return this.rooms.reduce((a, r) => a + r.itemsFound, 0) + (this.phase === 'done' ? 0 : this.room.itemsFound);
  }

  get itemsTotal(): number {
    return this.rooms.reduce((a, r) => a + r.itemsTotal, 0) + (this.phase === 'done' ? 0 : this.room.itemsTotal);
  }

  private makeRoom(): Room {
    const prev = this.room as Room | undefined;
    const r = new Room({
      level: this.level,
      levelIndex: this.levelIndex,
      difficulty: this.difficulty,
      seed: roomSeed(this.seed, this.levelIndex, this.take, this.wraps),
      take: this.take,
      taken: this.carried,
      nextPrompt: prev && prev.levelIndex === this.levelIndex ? prev.nextPrompt : undefined,
      bossHits: prev && prev.levelIndex === this.levelIndex ? prev.washer.hits : 0,
    });
    return r;
  }

  private unlock(id: AchievementId): void {
    if (this.unlocked.includes(id)) return;
    this.unlocked.push(id);
    this.events.push({ type: 'unlock', id });
  }

  private go(p: RunPhase): void {
    this.phase = p;
    this.phaseT = 0;
  }

  /** Finish the current room as if its goal were met (debug bridge; works in any phase but the end). */
  requestWin(): void {
    this.winRequested = true;
  }

  /** The machine catches the sock now (debug bridge). */
  requestCatch(): void {
    if (this.phase === 'play') this.room.forceCatch();
  }

  /**
   * Restart is allowed only while the room is still being played: intro, play, clapper, or caught with takes left.
   * A cleared, wrapped or lost room (or a catch on the last take) would double-count or escape a Dad loss.
   */
  get canRestart(): boolean {
    const p = this.phase;
    return p === 'intro' || p === 'play' || p === 'clapper' || (p === 'caught' && this.take < TAKES);
  }

  /** Pause-menu restart: the current room from take 1 (items already found stay found, like between takes). */
  restartRoom(): void {
    if (!this.canRestart) return;
    const before = this.events.length;
    this.bankTake();
    this.pending.push(...this.events.splice(before));
    this.take = 1;
    this.roomTime = 0;
    this.roomSeen = false;
    this.room = this.makeRoom();
    this.go('intro');
  }

  /** Account the room's take score into the run (pickups and prompts of that take). */
  private bankTake(): void {
    this.score += this.room.itemScore;
    this.room.itemScore = 0;
    this.promptsAnswered += this.room.promptsYes;
    this.promptsShown += this.room.promptsTotal;
    this.room.promptsYes = 0;
    this.room.promptsTotal = 0;
    this.roomSeen ||= this.room.seen;
    this.carried = this.room.takenSet();
    // checked whenever prompts are banked: a clear, a catch (so also a Dad loss) or a restart
    if (this.promptsAnswered >= 10) this.unlock('yes-man');
  }

  step(dt: number, input: InputFrame): void {
    this.events = this.pending;
    this.pending = [];
    this.snapped = false;
    if (this.winRequested && this.phase !== 'clear' && this.phase !== 'reunion' && this.phase !== 'done' && this.phase !== 'lost') {
      this.winRequested = false;
      this.room.forceWin();
      this.finishRoom();
      return;
    }
    this.winRequested = false;
    this.phaseT += dt;
    switch (this.phase) {
      case 'intro':
        if (this.phaseT >= PHASE.intro) this.go('play');
        break;
      case 'play': {
        this.room.step(dt, input);
        const promptPaused = this.room.prompt?.mode === 'dad-says-no';
        if (!promptPaused) {
          this.time += dt;
          this.roomTime += dt;
        }
        for (const e of this.room.drainEvents()) {
          if (e.type === 'unlock') this.unlock(e.id);
          else this.events.push(e);
        }
        if (this.room.cleared) this.finishRoom();
        else if (this.room.caught) {
          this.catches++;
          this.bankTake();
          this.events.push({ type: 'scream', take: Math.min(4, this.catches) as Take });
          this.events.push({ type: 'duck', amount: 0.6, seconds: 1.6 });
          this.go('caught');
        }
        break;
      }
      case 'caught':
        if (this.phaseT >= PHASE.caught) {
          if (this.take >= TAKES) {
            this.go('wrap');
            this.events.push({ type: 'sfx', id: 'gameOver' });
          } else this.go('clapper');
        }
        break;
      case 'clapper':
        if (this.phaseT - dt < PHASE.clapper * PHASE.clapperSnap && this.phaseT >= PHASE.clapper * PHASE.clapperSnap) {
          this.snapped = true;
          this.events.push({ type: 'sfx', id: 'clapper' });
          this.take = Math.min(TAKES, this.take + 1) as Take;
          this.room = this.makeRoom();
        }
        if (this.phaseT >= PHASE.clapper) this.go('play');
        break;
      case 'wrap':
        if (this.phaseT >= PHASE.wrap) {
          if (this.difficulty === 'dad') {
            this.takesUsed += this.take;
            this.go('lost');
          } else {
            this.takesUsed += this.take;
            this.wraps++;
            this.take = 1;
            this.room = this.makeRoom();
            this.go('intro');
          }
        }
        break;
      case 'lost':
        if (this.phaseT >= PHASE.lost) this.go('done');
        break;
      case 'clear':
        if (this.phaseT >= PHASE.clear) {
          if (this.isFinalLevel) this.go('done');
          else {
            this.levelIndex++;
            this.take = 1;
            this.wraps = 0;
            this.roomTime = 0;
            this.roomSeen = false;
            this.carried = new Set();
            this.room = this.makeRoom();
            this.go('intro');
          }
        }
        break;
      case 'reunion':
        if (this.phaseT >= PHASE.reunion) this.go('done');
        break;
      case 'done':
        break;
    }
  }

  /** Room goal met: bank score, bonuses and achievements, then the clear (or reunion) phase. */
  private finishRoom(): void {
    this.bankTake();
    const r = this.room;
    const timeBonus = Math.max(0, Math.round((this.level.par - this.roomTime) * SCORE.timeBonus));
    const takesBonus = (TAKES - this.take) * SCORE.takeBonus;
    this.score += timeBonus + takesBonus;
    this.takesUsed += this.take;
    this.rooms.push({
      levelIndex: this.levelIndex, time: this.roomTime, take: this.take, score: this.score,
      itemsFound: r.itemsFound, itemsTotal: r.itemsTotal, seen: this.roomSeen,
    });
    if (this.levelIndex === 0) this.unlock('first-pair');
    if (this.take === TAKES) this.unlock('take-four');
    if (r.itemsTotal > 0 && r.itemsFound === r.itemsTotal) this.unlock('lint-collector');
    if (!this.roomSeen) this.unlock('ghost-sock');
    this.events.push({ type: 'sfx', id: this.isFinalLevel ? 'reunion' : 'levelClear' });
    if (this.isFinalLevel) {
      this.events.push({ type: 'particles', kind: 'confetti', x: r.sock.x, y: r.sock.y, count: 80, speed: 260 });
      this.events.push({ type: 'particles', kind: 'heart', x: r.sock.x, y: r.sock.y - 20, count: 12, speed: 80 });
      this.events.push({ type: 'sfx', id: 'cheer' });
      const complete = this.startLevel === 0;
      if (complete && this.time < this.parTotal) this.unlock('speed-sock');
      if (complete && this.difficulty === 'dad') this.unlock('dad-won');
      this.go('reunion');
    } else this.go('clear');
  }

  /** The run's result for the win scene. */
  result(): RunResult {
    return {
      difficulty: this.difficulty,
      time: Math.round(this.time * 100) / 100,
      score: this.score,
      takesUsed: this.takesUsed,
      itemsFound: this.rooms.reduce((a, r) => a + r.itemsFound, 0),
      itemsTotal: this.rooms.reduce((a, r) => a + r.itemsTotal, 0),
      promptsAnswered: this.promptsAnswered,
      completed: this.rooms.some((r) => r.levelIndex === this.levels.length - 1),
      fullRun: this.startLevel === 0,
    };
  }
}

/** Progress after a room is cleared (unlock the next level) — pure. */
export function progressAfterClear(p: Progress, d: Difficulty, levelIndex: number, levelCount: number): Progress {
  const next = Math.min(levelCount - 1, levelIndex + 1);
  if (p.unlocked[d] >= next) return p;
  return { ...p, unlocked: { ...p.unlocked, [d]: next } };
}

/**
 * Progress after a finished run — pure, and the one place that decides best times. Only a full run (started from
 * the first room) can set a best time, count a Dad win or earn hall-of-socks. Returns the new progress, the
 * achievements it earns and whether the run set a new record.
 */
export function progressAfterRun(
  p: Progress, r: RunResult, fullRun = r.fullRun ?? false,
): { progress: Progress; unlock: AchievementId[]; newRecord: boolean } {
  const unlock: AchievementId[] = [];
  if (!r.completed || !fullRun) return { progress: p, unlock, newRecord: false };
  const prev = p.best[r.difficulty];
  const newRecord = r.time > 0 && (prev === null || r.time < prev);
  const best = newRecord ? { ...p.best, [r.difficulty]: r.time } : p.best;
  const progress: Progress = {
    ...p,
    best,
    dadWins: p.dadWins + (r.difficulty === 'dad' ? 1 : 0),
  };
  if (best.easy !== null && best.normal !== null && best.dad !== null) unlock.push('hall-of-socks');
  return { progress, unlock, newRecord };
}

/** Progress when a run starts from the first room. */
export function progressAfterStart(p: Progress): Progress {
  return { ...p, runs: p.runs + 1 };
}
