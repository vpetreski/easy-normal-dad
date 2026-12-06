// The room as geometry: tiles, furniture rects, collision, line of sight and passability.
// Coordinates here are room-local design px (0..COLS*TILE, 0..ROWS*TILE); the scene adds ROOM_X/ROOM_Y.
import type { Difficulty, Furniture, LevelDef, PickupKind, Rect, Vec2 } from '../contracts';
import { COLS, ROWS, TILE } from '../contracts';
import { circleRectPush } from '../engine/math';

export interface ItemDef {
  id: number;
  kind: PickupKind;
  tx: number;
  ty: number;
}

export interface Blocker {
  rect: Rect;
  /** Index into level.furniture, or -1 for a wall run. */
  furniture: number;
}

/** What blocks whom: walls block everything; a hideable piece lets the sock slide under but stops machines. */
export type Mover = 'sock' | 'machine' | 'sight';

export const tileCenter = (tx: number, ty: number): Vec2 => ({ x: (tx + 0.5) * TILE, y: (ty + 0.5) * TILE });
export const toTile = (p: Vec2): { tx: number; ty: number } => ({ tx: Math.floor(p.x / TILE), ty: Math.floor(p.y / TILE) });
export const furnitureRect = (f: Furniture): Rect => ({ x: f.x * TILE, y: f.y * TILE, w: f.w * TILE, h: f.h * TILE });

const ITEM_CHARS: Record<string, PickupKind> = { c: 'coin', b: 'button', k: 'brick', g: 'pick', m: 'massage', z: 'pizza' };

/** Furniture that the sock may slide under (and hide). */
export const isHideable = (f: Furniture): boolean => f.hideable;
export const blocksSock = (f: Furniture): boolean => f.solid && !f.hideable;
export const blocksMachine = (f: Furniture): boolean => f.solid || f.hideable;
export const blocksSight = (f: Furniture): boolean => f.solid && !f.hideable;

/** Parsed, static view of one level at one difficulty. Dynamic bits (door, radiator) are passed as flags. */
export class RoomGrid {
  readonly cols = COLS;
  readonly rows = ROWS;
  readonly chars: string[][];
  readonly start: { tx: number; ty: number };
  readonly washer: { tx: number; ty: number };
  readonly dryer: { tx: number; ty: number } | null;
  readonly pair: { tx: number; ty: number } | null;
  readonly exit: { tx: number; ty: number } | null;
  readonly items: ItemDef[];
  readonly furniture: Furniture[];
  readonly rects: Rect[];
  /** Index of the radiator (boss level) or -1. */
  readonly radiator: number;

  constructor(readonly level: LevelDef, readonly difficulty: Difficulty) {
    this.chars = level.map.map((r) => [...r]);
    let start = { tx: 1, ty: 1 }, washer = { tx: 2, ty: 2 };
    let dryer: RoomGrid['dryer'] = null, pair: RoomGrid['pair'] = null, exit: RoomGrid['exit'] = null;
    const items: ItemDef[] = [];
    const dad = difficulty === 'dad';
    for (let y = 0; y < this.chars.length; y++) {
      const row = this.chars[y]!;
      for (let x = 0; x < row.length; x++) {
        const c = row[x]!;
        if (c === 'S') start = { tx: x, ty: y };
        else if (c === 'W') washer = { tx: x, ty: y };
        else if (c === 'D') { if (dad) dryer = { tx: x, ty: y }; }
        else if (c === 'P') { if (!dad) pair = { tx: x, ty: y }; }
        else if (c === 'R') { if (dad) pair = { tx: x, ty: y }; }
        else if (c === 'E') exit = { tx: x, ty: y };
        else if (ITEM_CHARS[c]) items.push({ id: items.length, kind: ITEM_CHARS[c]!, tx: x, ty: y });
      }
    }
    this.start = start;
    this.washer = washer;
    this.dryer = dryer;
    this.pair = pair;
    this.exit = exit;
    this.items = items;
    this.furniture = level.furniture;
    this.rects = level.furniture.map(furnitureRect);
    this.radiator = level.boss ? level.furniture.findIndex((f) => f.kind === 'radiator') : -1;
  }

  char(tx: number, ty: number): string {
    return this.chars[ty]?.[tx] ?? '#';
  }

  /** A wall tile (or outside the room, or the exit while it is closed). */
  solidTile(tx: number, ty: number, doorOpen: boolean): boolean {
    if (tx < 0 || ty < 0 || tx >= COLS || ty >= ROWS) return true;
    const c = this.char(tx, ty);
    if (c === '#') return true;
    if (c === 'E') return !doorOpen;
    return false;
  }

  /** Furniture indices that block this mover right now (a broken radiator blocks nothing). */
  blockers(mover: Mover, radiatorBroken: boolean): number[] {
    const out: number[] = [];
    this.furniture.forEach((f, i) => {
      if (i === this.radiator && radiatorBroken) return;
      const b = mover === 'sock' ? blocksSock(f) : mover === 'machine' ? blocksMachine(f) : blocksSight(f);
      if (b) out.push(i);
    });
    return out;
  }
}

/** Dynamic collision context: the grid plus the current door/radiator flags and blocker lists. */
export class Geometry {
  private sockB: number[];
  private machineB: number[];
  private sightB: number[];
  constructor(readonly grid: RoomGrid, public doorOpen = false, public radiatorBroken = false) {
    this.sockB = grid.blockers('sock', radiatorBroken);
    this.machineB = grid.blockers('machine', radiatorBroken);
    this.sightB = grid.blockers('sight', radiatorBroken);
  }

  set(doorOpen: boolean, radiatorBroken: boolean): void {
    this.doorOpen = doorOpen;
    this.radiatorBroken = radiatorBroken;
    this.sockB = this.grid.blockers('sock', radiatorBroken);
    this.machineB = this.grid.blockers('machine', radiatorBroken);
    this.sightB = this.grid.blockers('sight', radiatorBroken);
  }

  list(mover: Mover): number[] {
    return mover === 'sock' ? this.sockB : mover === 'machine' ? this.machineB : this.sightB;
  }

  /** True when a circle at (x, y) overlaps nothing that blocks the mover. */
  circleFree(x: number, y: number, r: number, mover: Mover): boolean {
    const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r) / TILE);
    const y0 = Math.floor((y - r) / TILE), y1 = Math.floor((y + r) / TILE);
    for (let ty = y0; ty <= y1; ty++)
      for (let tx = x0; tx <= x1; tx++)
        if (this.grid.solidTile(tx, ty, this.doorOpen) && circleRectPush(x, y, r, { x: tx * TILE, y: ty * TILE, w: TILE, h: TILE }))
          return false;
    for (const i of this.list(mover)) if (circleRectPush(x, y, r, this.grid.rects[i]!)) return false;
    return true;
  }

  /**
   * Move a circle by (dx, dy) and push it out of walls and blockers (deepest overlap first), so it slides along
   * surfaces. Returns the corrected position, the total push and the furniture it touched (-1 = wall).
   */
  move(pos: Vec2, dx: number, dy: number, r: number, mover: Mover): { x: number; y: number; push: Vec2; hits: number[] } {
    let x = pos.x + dx, y = pos.y + dy;
    const push = { x: 0, y: 0 };
    const hits: number[] = [];
    for (let iter = 0; iter < 6; iter++) {
      let best: Vec2 | null = null, bestD = 0, bestHit = -2;
      const x0 = Math.floor((x - r) / TILE), x1 = Math.floor((x + r) / TILE);
      const y0 = Math.floor((y - r) / TILE), y1 = Math.floor((y + r) / TILE);
      for (let ty = y0; ty <= y1; ty++)
        for (let tx = x0; tx <= x1; tx++) {
          if (!this.grid.solidTile(tx, ty, this.doorOpen)) continue;
          const p = this.tilePush(x, y, r, tx, ty);
          if (p) {
            const d = p.x * p.x + p.y * p.y;
            if (d > bestD) { best = p; bestD = d; bestHit = -1; }
          }
        }
      for (const i of this.list(mover)) {
        const p = circleRectPush(x, y, r, this.grid.rects[i]!);
        if (p) {
          const d = p.x * p.x + p.y * p.y;
          if (d > bestD) { best = p; bestD = d; bestHit = i; }
        }
      }
      if (!best) break;
      x += best.x;
      y += best.y;
      push.x += best.x;
      push.y += best.y;
      if (!hits.includes(bestHit)) hits.push(bestHit);
    }
    return { x, y, push, hits };
  }

  /**
   * Push a circle out of a solid tile. When the centre is inside the tile, only faces that open onto a free tile
   * count, so a circle deep in a wall run is pushed back into the room instead of along the run.
   */
  private tilePush(x: number, y: number, r: number, tx: number, ty: number): Vec2 | null {
    const rect = { x: tx * TILE, y: ty * TILE, w: TILE, h: TILE };
    const inside = x > rect.x && x < rect.x + TILE && y > rect.y && y < rect.y + TILE;
    if (!inside) return circleRectPush(x, y, r, rect);
    const solid = (a: number, b: number) => this.grid.solidTile(a, b, this.doorOpen);
    const faces: [number, Vec2][] = [];
    if (!solid(tx - 1, ty)) faces.push([x - rect.x, { x: -(x - rect.x + r), y: 0 }]);
    if (!solid(tx + 1, ty)) faces.push([rect.x + TILE - x, { x: rect.x + TILE - x + r, y: 0 }]);
    if (!solid(tx, ty - 1)) faces.push([y - rect.y, { x: 0, y: -(y - rect.y + r) }]);
    if (!solid(tx, ty + 1)) faces.push([rect.y + TILE - y, { x: 0, y: rect.y + TILE - y + r }]);
    if (!faces.length) return circleRectPush(x, y, r, rect);
    faces.sort((a, b) => a[0] - b[0]);
    return faces[0]![1];
  }

  /** Line of sight between two points: walls (Amanatides–Woo walk) and sight-blocking furniture (slab test). */
  lineOfSight(a: Vec2, b: Vec2): boolean {
    if (segmentHitsSolidTile(a, b, (tx, ty) => this.grid.solidTile(tx, ty, this.doorOpen))) return false;
    for (const i of this.sightB) if (segmentHitsRect(a, b, this.grid.rects[i]!)) return false;
    return true;
  }

  /** A circle can travel the straight segment a→b without touching anything (sampled every 6 px). */
  clearPath(a: Vec2, b: Vec2, r: number, mover: Mover): boolean {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const n = Math.max(1, Math.ceil(d / 6));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      if (!this.circleFree(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, r, mover)) return false;
    }
    return true;
  }

  /** Where in this tile a circle of radius r fits (tile centre first, then nudged), or null. */
  fitInTile(tx: number, ty: number, r: number, mover: Mover): Vec2 | null {
    if (this.grid.solidTile(tx, ty, this.doorOpen)) return null;
    const c = tileCenter(tx, ty);
    const s = Math.max(2, Math.min(TILE / 2 - 1, r - TILE / 2 + 3));
    const offs = [0, -s, s];
    for (const oy of offs) for (const ox of offs) if (this.circleFree(c.x + ox, c.y + oy, r, mover)) return { x: c.x + ox, y: c.y + oy };
    return null;
  }

  /** Passability grid for a mover of radius r (index ty*COLS+tx). */
  passable(r: number, mover: Mover): boolean[] {
    const out: boolean[] = new Array(COLS * ROWS).fill(false);
    for (let ty = 0; ty < ROWS; ty++) for (let tx = 0; tx < COLS; tx++) out[ty * COLS + tx] = this.fitInTile(tx, ty, r, mover) !== null;
    return out;
  }
}

/** Segment vs axis-aligned rect (slab method). Touching the boundary counts as a hit. */
export function segmentHitsRect(a: Vec2, b: Vec2, r: Rect): boolean {
  let t0 = 0, t1 = 1;
  const dx = b.x - a.x, dy = b.y - a.y;
  const p = [-dx, dx, -dy, dy];
  const q = [a.x - r.x, r.x + r.w - a.x, a.y - r.y, r.y + r.h - a.y];
  for (let i = 0; i < 4; i++) {
    const pi = p[i]!, qi = q[i]!;
    if (Math.abs(pi) < 1e-12) {
      if (qi < 0) return false;
    } else {
      const t = qi / pi;
      if (pi < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
      else { if (t < t0) return false; if (t < t1) t1 = t; }
    }
  }
  return t0 <= t1;
}

/** Walk the tiles a segment crosses (Amanatides–Woo) and report whether any of them is solid. */
export function segmentHitsSolidTile(a: Vec2, b: Vec2, solid: (tx: number, ty: number) => boolean): boolean {
  let tx = Math.floor(a.x / TILE), ty = Math.floor(a.y / TILE);
  const ex = Math.floor(b.x / TILE), ey = Math.floor(b.y / TILE);
  const dx = b.x - a.x, dy = b.y - a.y;
  const stepX = dx > 0 ? 1 : -1, stepY = dy > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(TILE / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(TILE / dy) : Infinity;
  let tMaxX = dx !== 0 ? ((dx > 0 ? (tx + 1) * TILE - a.x : a.x - tx * TILE) / Math.abs(dx)) : Infinity;
  let tMaxY = dy !== 0 ? ((dy > 0 ? (ty + 1) * TILE - a.y : a.y - ty * TILE) / Math.abs(dy)) : Infinity;
  for (let guard = 0; guard < COLS + ROWS + 4; guard++) {
    if (solid(tx, ty)) return true;
    if (tx === ex && ty === ey) return false;
    if (tMaxX < tMaxY) { if (tMaxX > 1) return false; tMaxX += tDeltaX; tx += stepX; }
    else { if (tMaxY > 1) return false; tMaxY += tDeltaY; ty += stepY; }
  }
  return false;
}
