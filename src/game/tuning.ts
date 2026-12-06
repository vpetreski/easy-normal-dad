// Gameplay tuning. Base values from docs/DESIGN.md ("Tuning"); deviations are commented with the reason.
import type { Difficulty } from '../contracts';

export const SOCK = {
  radius: 15,
  maxSpeed: 230,
  accel: 1800,
  friction: 12,
  dashSpeed: 620,
  dashTime: 0.18,
  dashCooldown: 1.1,
  /** Invulnerability after the dash itself ends (the dash is always invulnerable). */
  dashGrace: 0.12,
  /** Standing still this long on a hideable piece slides the sock under it. */
  hideDelay: 0.12,
  hideSpeed: 25,
  /** Puddles: almost no grip. */
  puddleFriction: 1.1,
  puddleAccel: 520,
  /** Loose plastic brick on the floor: ouch, slowed. */
  brickSlow: 0.45,
  brickSlowTime: 0.8,
} as const;

export const WASHER = {
  radius: 26,
  patrol: 70,
  chase: 120,
  turnRate: 3.2,
  telegraph: { easy: 0.95, normal: 0.8, dad: 0.5 } as Record<Difficulty, number>,
  spinSpeed: 520,
  spinTime: 0.9,
  stunned: 1.4,
  vision: { easy: { range: 280, fov: (64 * Math.PI) / 180 }, normal: { range: 300, fov: (70 * Math.PI) / 180 }, dad: { range: 380, fov: (90 * Math.PI) / 180 } },
  /** Charge only within this distance with a clear straight line. */
  chargeRange: 250,
  chargeCooldown: 2.2,
  /** Chase keeps the last known position this long after losing sight before it searches. */
  loseGrace: 0.6,
  sweepTime: 2.6,
  /** Seconds asleep at the start of a room before it wakes and patrols (room 1: the tutorial beat). */
  wakeDelay: 2,
  wakeDelayFirstRoom: 4,
} as const;

export const DRYER = {
  radius: 26,
  speed: 85,
  hearing: 260,
  /** The dryer hears a moving sock; a still one is silent. */
  hearSpeed: 60,
  lintEvery: 4,
  lintRange: 220,
  lintPush: 190,
} as const;

export const BOSS = {
  radius: 40,
  hits: 3,
  /** Per hit: speed multiplier gain and telegraph shrink. */
  rageSpeed: 0.15,
  rageTelegraph: 0.15,
} as const;

export const MASSAGE = { easy: 9, normal: 6, dad: 4 } as Record<Difficulty, number>;

export const PROMPT = {
  dadEveryMin: 20,
  dadEveryMax: 35,
  timeout: 3,
  boost: 1.35,
  boostTime: 4,
  /** The pizza gag: the No is pressed for you after this long if the UI does not answer first. */
  pizzaAuto: 2.4,
} as const;

export const SCORE = { coin: 10, button: 25, pick: 50, brick: 100, massage: 0, timeBonus: 10, takeBonus: 250, promptBonus: 25 } as const;

export const PHASE = {
  intro: 2.2,
  caught: 1.5,
  hitStop: 0.14,
  clapper: 1.2,
  /** Fraction of the clapper phase at which the sticks snap (the room resets then). */
  clapperSnap: 0.55,
  wrap: 2.2,
  lost: 3,
  clear: 2,
  reunion: 3,
} as const;

export const TAKES = 4;
