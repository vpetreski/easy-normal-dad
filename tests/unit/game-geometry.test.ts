import { describe, expect, it } from 'vitest';
import { TILE } from '../../src/contracts';
import { Geometry, RoomGrid, segmentHitsRect, tileCenter } from '../../src/game/grid';
import { OPEN, furn, put, testLevel } from '../../src/game/testkit';

const geoFor = (map: string[], f = [] as ReturnType<typeof furn>[]) => {
  const g = new RoomGrid(testLevel(map, f), 'normal');
  return new Geometry(g);
};

describe('line of sight', () => {
  it('is clear across an open room', () => {
    const geo = geoFor(put(OPEN, [[3, 3, 'S'], [20, 3, 'W']]));
    expect(geo.lineOfSight(tileCenter(3, 3), tileCenter(20, 3))).toBe(true);
    expect(geo.lineOfSight(tileCenter(2, 2), tileCenter(22, 11))).toBe(true);
  });
  it('is blocked by a wall', () => {
    const geo = geoFor(put(OPEN, [[10, 1, '#'], [10, 2, '#'], [10, 3, '#'], [10, 4, '#']]));
    expect(geo.lineOfSight(tileCenter(3, 3), tileCenter(20, 3))).toBe(false);
    expect(geo.lineOfSight(tileCenter(3, 8), tileCenter(20, 8))).toBe(true);
  });
  it('is blocked by solid furniture but not by a hideable piece or a rug', () => {
    const solid = geoFor(OPEN, [furn('cabinet', 10, 3, 1, 1)]);
    expect(solid.lineOfSight(tileCenter(3, 3), tileCenter(20, 3))).toBe(false);
    const bed = geoFor(OPEN, [furn('bed', 10, 3, 2, 1, true)]);
    expect(bed.lineOfSight(tileCenter(3, 3), tileCenter(20, 3))).toBe(true);
    const rug = geoFor(OPEN, [furn('rug', 10, 3, 2, 1, false, false)]);
    expect(rug.lineOfSight(tileCenter(3, 3), tileCenter(20, 3))).toBe(true);
  });
  it('segment vs rect handles misses, hits and grazes', () => {
    const r = { x: 10, y: 10, w: 10, h: 10 };
    expect(segmentHitsRect({ x: 0, y: 0 }, { x: 30, y: 30 }, r)).toBe(true);
    expect(segmentHitsRect({ x: 0, y: 0 }, { x: 30, y: 0 }, r)).toBe(false);
    expect(segmentHitsRect({ x: 0, y: 15 }, { x: 5, y: 15 }, r)).toBe(false);
    expect(segmentHitsRect({ x: 15, y: 0 }, { x: 15, y: 40 }, r)).toBe(true);
  });
});

describe('collision', () => {
  it('pushes a circle out of a wall and lets it slide along it', () => {
    const geo = geoFor(OPEN);
    // moving left into the left wall from x = 1.5 tiles
    const start = { x: TILE * 1.5, y: TILE * 5.5 };
    const res = geo.move(start, -40, 10, 15, 'sock');
    expect(res.x).toBeCloseTo(TILE + 15, 5);
    expect(res.y).toBeCloseTo(start.y + 10, 5); // the vertical part survives: sliding
    expect(res.hits).toContain(-1);
  });
  it('blocks the sock on solid furniture but lets it slide under a hideable piece', () => {
    const geo = geoFor(OPEN, [furn('cabinet', 10, 5, 2, 1), furn('bed', 4, 5, 2, 2, true)]);
    const toCabinet = geo.move({ x: TILE * 9.4, y: TILE * 5.5 }, 20, 0, 15, 'sock');
    expect(toCabinet.x).toBeLessThanOrEqual(TILE * 10 - 15 + 1e-6);
    expect(toCabinet.hits).toContain(0);
    const toBed = geo.move({ x: TILE * 3.4, y: TILE * 5.5 }, 20, 0, 15, 'sock');
    expect(toBed.x).toBeCloseTo(TILE * 3.4 + 20, 5);
    // ... but machines bump into the bed
    const machine = geo.move({ x: TILE * 3.2, y: TILE * 5.9 }, 20, 0, 26, 'machine');
    expect(machine.x).toBeLessThan(TILE * 3.2 + 20);
  });
  it('a closed exit is a wall; an open one is not', () => {
    const map = put(OPEN, [[25, 5, 'E']]);
    const g = new RoomGrid(testLevel(map), 'normal');
    expect(g.solidTile(25, 5, false)).toBe(true);
    expect(g.solidTile(25, 5, true)).toBe(false);
  });
  it('a 1-tile gap lets the sock through but not a washer', () => {
    const map = put(OPEN, [[10, 1, '#'], [10, 2, '#'], [10, 3, '#'], [10, 5, '#'], [10, 6, '#'], [10, 7, '#'], [10, 8, '#'], [10, 9, '#'], [10, 10, '#'], [10, 11, '#'], [10, 12, '#']]);
    const geo = geoFor(map);
    expect(geo.fitInTile(10, 4, 15, 'sock')).not.toBeNull();
    expect(geo.fitInTile(10, 4, 26, 'machine')).toBeNull();
  });
});
