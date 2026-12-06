import { describe, expect, it } from 'vitest';
import { COLS, ROWS } from '../../src/contracts';
import { Geometry, RoomGrid, tileCenter } from '../../src/game/grid';
import { astar, buildNav, distanceField, smoothPath } from '../../src/game/path';
import { OPEN, furn, put, testLevel } from '../../src/game/testkit';

const open = () => {
  const p = new Array(COLS * ROWS).fill(true);
  for (let x = 0; x < COLS; x++) { p[x] = false; p[(ROWS - 1) * COLS + x] = false; }
  for (let y = 0; y < ROWS; y++) { p[y * COLS] = false; p[y * COLS + COLS - 1] = false; }
  return p;
};

describe('A*', () => {
  it('finds the straight path in an open room', () => {
    const path = astar(open(), { tx: 2, ty: 5 }, { tx: 10, ty: 5 })!;
    expect(path[0]).toEqual({ tx: 2, ty: 5 });
    expect(path[path.length - 1]).toEqual({ tx: 10, ty: 5 });
    expect(path.length).toBe(9);
  });
  it('goes around a wall and never cuts a corner', () => {
    const p = open();
    for (let y = 1; y <= 10; y++) p[y * COLS + 8] = false; // wall at x=8, open at y=11,12
    const path = astar(p, { tx: 4, ty: 3 }, { tx: 12, ty: 3 })!;
    expect(path).not.toBeNull();
    expect(path.some((t) => t.tx === 8 && t.ty >= 11)).toBe(true);
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1]!, b = path[i]!;
      if (a.tx !== b.tx && a.ty !== b.ty) {
        expect(p[a.ty * COLS + b.tx]).toBe(true);
        expect(p[b.ty * COLS + a.tx]).toBe(true);
      }
    }
  });
  it('returns null when the goal is walled in', () => {
    const p = open();
    for (const [x, y] of [[9, 4], [11, 4], [10, 3], [10, 5], [9, 3], [11, 3], [9, 5], [11, 5]]) p[y! * COLS + x!] = false;
    expect(astar(p, { tx: 2, ty: 2 }, { tx: 10, ty: 4 })).toBeNull();
  });
  it('prefers cheaper tiles when a cost is given', () => {
    const cost = (tx: number, ty: number) => (ty === 5 && tx > 3 && tx < 9 ? 10 : 0);
    const path = astar(open(), { tx: 2, ty: 5 }, { tx: 10, ty: 5 }, cost)!;
    expect(path.every((t) => !(t.ty === 5 && t.tx > 3 && t.tx < 9))).toBe(true);
  });
});

describe('smoothing and fields', () => {
  it('string-pulls an open path to a single straight segment', () => {
    const g = new RoomGrid(testLevel(OPEN), 'normal');
    const geo = new Geometry(g);
    const tiles = astar(open(), { tx: 2, ty: 2 }, { tx: 12, ty: 9 })!;
    const pts = smoothPath(geo, tiles, tileCenter(2, 2), 15, 'sock');
    expect(pts.length).toBe(1);
    expect(pts[0]).toEqual(tileCenter(12, 9));
  });
  it('distance field grows away from the source and is Infinity where unreachable', () => {
    const p = open();
    const d = distanceField(p, { tx: 5, ty: 5 });
    expect(d[5 * COLS + 5]).toBe(0);
    expect(d[5 * COLS + 8]).toBe(3);
    expect(d[0]).toBe(Infinity);
  });
  it('the nav graph closes a squeeze between two corners that tile passability misses', () => {
    // a wall corner at (9,5) and a desk at (11,6): the diagonal gap between them is 48 px, too narrow for r=26
    const map = put(OPEN, [[9, 1, '#'], [9, 2, '#'], [9, 3, '#'], [9, 4, '#'], [9, 5, '#']]);
    const g = new RoomGrid(testLevel(map, [furn('desk', 11, 6, 2, 1)]), 'normal');
    const geo = new Geometry(g);
    const nav = buildNav(geo, 26, 'machine');
    const up = 3; // DIRS index of (0,-1)
    const i = 6 * COLS + 10;
    expect(nav.pass[i]).toBe(true);
    expect(nav.pass[5 * COLS + 10]).toBe(true);
    expect(nav.edges[i]! & (1 << up)).toBe(0);
    // the sock (r = 15) fits through
    const snav = buildNav(geo, 15, 'sock');
    expect(snav.edges[i]! & (1 << up)).not.toBe(0);
  });
});
