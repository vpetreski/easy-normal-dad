// A* on the tile grid (8-connected, no corner cutting) with string-pulling, and Dijkstra distance fields.
import type { Vec2 } from '../contracts';
import { COLS, ROWS } from '../contracts';
import type { Geometry, Mover } from './grid';
import { tileCenter } from './grid';

export interface Tile {
  tx: number;
  ty: number;
}

const SQRT2 = Math.SQRT2;
export const DIRS: [number, number, number][] = [
  [1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1],
  [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2],
];

/** Binary min-heap keyed by f. */
class Heap {
  private ids: number[] = [];
  private keys: number[] = [];
  get size(): number {
    return this.ids.length;
  }
  push(id: number, key: number): void {
    const ids = this.ids, keys = this.keys;
    let i = ids.length;
    ids.push(id);
    keys.push(key);
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (keys[p]! <= key) break;
      ids[i] = ids[p]!;
      keys[i] = keys[p]!;
      i = p;
    }
    ids[i] = id;
    keys[i] = key;
  }
  pop(): number {
    const ids = this.ids, keys = this.keys;
    const top = ids[0]!;
    const lastId = ids.pop()!, lastKey = keys.pop()!;
    if (ids.length) {
      let i = 0;
      const n = ids.length;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i, mk = lastKey;
        if (l < n && keys[l]! < mk) { m = l; mk = keys[l]!; }
        if (r < n && keys[r]! < mk) m = r;
        if (m === i) break;
        ids[i] = ids[m]!;
        keys[i] = keys[m]!;
        i = m;
      }
      ids[i] = lastId;
      keys[i] = lastKey;
    }
    return top;
  }
}

const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < COLS && y < ROWS;

/** Extra cost of entering a tile (puddles and loose bricks are worth walking around). Default 0. */
export type TileCost = (tx: number, ty: number) => number;

/**
 * A* from a to b over `pass` (index ty*COLS+tx). Diagonals need both orthogonal neighbours passable.
 * Returns the tile path including both ends, or null.
 */
export function astar(pass: boolean[], a: Tile, b: Tile, cost?: TileCost, edges?: Uint8Array | null): Tile[] | null {
  if (!inside(a.tx, a.ty) || !inside(b.tx, b.ty)) return null;
  const start = a.ty * COLS + a.tx, goal = b.ty * COLS + b.tx;
  if (!pass[goal]) return null;
  const g = new Float64Array(COLS * ROWS).fill(Infinity);
  const from = new Int32Array(COLS * ROWS).fill(-1);
  const closed = new Uint8Array(COLS * ROWS);
  const h = (i: number): number => {
    const dx = Math.abs((i % COLS) - b.tx), dy = Math.abs(Math.floor(i / COLS) - b.ty);
    return Math.max(dx, dy) + (SQRT2 - 1) * Math.min(dx, dy);
  };
  const open = new Heap();
  g[start] = 0;
  open.push(start, h(start));
  while (open.size) {
    const cur = open.pop();
    if (closed[cur]) continue;
    closed[cur] = 1;
    if (cur === goal) break;
    const cx = cur % COLS, cy = Math.floor(cur / COLS);
    for (let k = 0; k < 8; k++) {
      const [dx, dy, step] = DIRS[k]!;
      const nx = cx + dx, ny = cy + dy;
      if (!inside(nx, ny)) continue;
      const ni = ny * COLS + nx;
      if (!pass[ni] || closed[ni]) continue;
      if (edges && pass[cur] && !(edges[cur]! & (1 << k))) continue;
      if (dx && dy && (!pass[cy * COLS + nx] || !pass[ny * COLS + cx])) continue;
      const ng = g[cur]! + step + (cost ? cost(nx, ny) : 0);
      if (ng < g[ni]!) {
        g[ni] = ng;
        from[ni] = cur;
        open.push(ni, ng + h(ni));
      }
    }
  }
  if (from[goal] === -1 && goal !== start) return null;
  const out: Tile[] = [];
  for (let i = goal; i !== -1; i = from[i]!) {
    out.push({ tx: i % COLS, ty: Math.floor(i / COLS) });
    if (i === start) break;
  }
  return out.reverse();
}

/** String-pulling: drop waypoints the mover can skip in a straight line. Returns px points (excluding the start). */
export function smoothPath(geo: Geometry, path: Tile[], from: Vec2, r: number, mover: Mover): Vec2[] {
  const pts = path.map((t) => tileCenter(t.tx, t.ty));
  if (pts.length) pts[0] = from;
  const out: Vec2[] = [];
  let anchor = from;
  let i = 1;
  while (i < pts.length) {
    let j = pts.length - 1;
    for (; j > i; j--) if (geo.clearPath(anchor, pts[j]!, r, mover)) break;
    out.push(pts[j]!);
    anchor = pts[j]!;
    i = j + 1;
  }
  return out;
}

/** Dijkstra distance (in tiles) from `src` to every passable tile; Infinity where unreachable. */
export function distanceField(pass: boolean[], src: Tile, cost?: TileCost, edges?: Uint8Array | null): Float64Array {
  const d = new Float64Array(COLS * ROWS).fill(Infinity);
  if (!inside(src.tx, src.ty)) return d;
  const s = src.ty * COLS + src.tx;
  d[s] = 0;
  const open = new Heap();
  open.push(s, 0);
  const done = new Uint8Array(COLS * ROWS);
  while (open.size) {
    const cur = open.pop();
    if (done[cur]) continue;
    done[cur] = 1;
    const cx = cur % COLS, cy = Math.floor(cur / COLS);
    for (let k = 0; k < 8; k++) {
      const [dx, dy, step] = DIRS[k]!;
      const nx = cx + dx, ny = cy + dy;
      if (!inside(nx, ny)) continue;
      const ni = ny * COLS + nx;
      if (!pass[ni] || done[ni]) continue;
      if (edges && pass[cur] && !(edges[cur]! & (1 << k))) continue;
      if (dx && dy && (!pass[cy * COLS + nx] || !pass[ny * COLS + cx])) continue;
      const nd = d[cur]! + step + (cost ? cost(nx, ny) : 0);
      if (nd < d[ni]!) {
        d[ni] = nd;
        open.push(ni, nd);
      }
    }
  }
  return d;
}

/** A navigation graph for one mover: standable tiles and which neighbour moves a circle can really make. */
export interface Nav {
  pass: boolean[];
  /** Bit k of edges[i] is set when the move DIRS[k] out of tile i is clear for the circle. */
  edges: Uint8Array;
}

/**
 * Build the graph: a tile is standable when the circle fits somewhere in it; a move is allowed when the circle
 * can slide straight from one fit position to the other (this closes squeezes between two corners).
 */
export function buildNav(geo: Geometry, r: number, mover: Mover): Nav {
  const pass = geo.passable(r, mover);
  const fits: (Vec2 | null)[] = pass.map((p, i) => (p ? geo.fitInTile(i % COLS, Math.floor(i / COLS), r, mover) : null));
  const edges = new Uint8Array(COLS * ROWS);
  for (let i = 0; i < pass.length; i++) {
    const a = fits[i];
    if (!a) continue;
    const cx = i % COLS, cy = Math.floor(i / COLS);
    for (let k = 0; k < 8; k++) {
      const [dx, dy] = DIRS[k]!;
      const nx = cx + dx, ny = cy + dy;
      if (!inside(nx, ny)) continue;
      const b = fits[ny * COLS + nx];
      if (b && geo.clearPath(a, b, r - 1, mover)) edges[i] = edges[i]! | (1 << k);
    }
  }
  return { pass, edges };
}
