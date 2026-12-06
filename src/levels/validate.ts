// Level validator: every rule a room must satisfy to be fair and readable. Used by the unit tests.
import type { Difficulty, FurnitureKind, LevelDef } from '../contracts';
import { COLS, ROOM_X, ROOM_Y, ROWS, TILE, VIEW_H, VIEW_W } from '../contracts';
import { Geometry, RoomGrid, blocksSock } from '../game/grid';
import { astar, buildNav, distanceField } from '../game/path';
import { BOSS, SOCK, WASHER } from '../game/tuning';

const LEGEND = new Set([...'#.~xSWDPREcbkgmz']);
const HIDEABLE: FurnitureKind[] = ['bed', 'couch', 'desk', 'duvet-booth', 'laundry-basket'];

/** Touch layout (design px), mirrored from src/engine/input.ts: dash button bottom-right, the left thumb's usual area. */
export const TOUCH_DASH = { x: VIEW_W - 130, y: VIEW_H - 130, r: 74 };
export const TOUCH_THUMB = { x0: 0, x1: 300, y0: 480, y1: VIEW_H };

/** Would the centre of tile (x, y) be hidden under a thumb or the dash button on a phone? */
export function underTouchControls(x: number, y: number): boolean {
  const cx = ROOM_X + (x + 0.5) * TILE, cy = ROOM_Y + (y + 0.5) * TILE;
  if (Math.hypot(cx - TOUCH_DASH.x, cy - TOUCH_DASH.y) < TOUCH_DASH.r + 40) return true;
  return cx >= TOUCH_THUMB.x0 && cx < TOUCH_THUMB.x1 && cy >= TOUCH_THUMB.y0 && cy <= TOUCH_THUMB.y1;
}

const count = (l: LevelDef, c: string): number => l.map.join('').split(c).length - 1;

export function validateLevel(level: LevelDef, index: number, difficulty: Difficulty): string[] {
  const errs: string[] = [];
  const e = (m: string) => errs.push(`${level.id}/${difficulty}: ${m}`);
  if (level.map.length !== ROWS) e(`map has ${level.map.length} rows, want ${ROWS}`);
  level.map.forEach((r, y) => {
    if (r.length !== COLS) e(`row ${y} has ${r.length} cols, want ${COLS}`);
    [...r].forEach((c, x) => {
      if (!LEGEND.has(c)) e(`unknown char '${c}' at ${x},${y}`);
      const border = x === 0 || y === 0 || x === COLS - 1 || y === ROWS - 1;
      if (border && c !== '#' && c !== 'E') e(`border tile '${c}' at ${x},${y} must be a wall or the exit`);
      if (!border && c === 'E') e(`exit at ${x},${y} must sit in the outer wall`);
    });
  });
  if (count(level, 'S') !== 1) e(`want exactly one S, got ${count(level, 'S')}`);
  if (count(level, 'W') !== 1) e(`want exactly one W, got ${count(level, 'W')}`);
  if (count(level, 'D') > 1) e('more than one D');
  if (index === 0 && count(level, 'D') > 0) e('the dryer joins from room 2; room 1 has no D');
  if (index > 0 && count(level, 'D') !== 1) e('rooms 2–5 need one D (the Dad-mode dryer)');
  if (level.goal === 'exit') {
    if (count(level, 'E') !== 1) e(`exit room wants exactly one E, got ${count(level, 'E')}`);
    if (count(level, 'g') !== 1) e(`exit room wants exactly one key item (g), got ${count(level, 'g')}`);
    if (count(level, 'P') + count(level, 'R') > 0) e('exit room has a pair');
  } else {
    if (count(level, 'P') !== 1 || count(level, 'R') !== 1) e('pair room wants one P and one R');
  }
  if (!(level.par > 0)) e('par must be positive');
  for (const d of ['easy', 'normal', 'dad'] as const) {
    if (!(level.darkness[d] >= 0 && level.darkness[d] <= 1)) e(`darkness.${d} out of range`);
    if (!(level.machineSpeed[d] > 0)) e(`machineSpeed.${d} must be positive`);
  }
  if (!(level.darkness.easy <= level.darkness.normal && level.darkness.normal <= level.darkness.dad)) e('darkness must rise with difficulty');
  for (const l of level.lights) if (l.x < 0 || l.y < 0 || l.x > COLS || l.y > ROWS) e(`light out of bounds at ${l.x},${l.y}`);
  // phones: the touch controls (src/engine/input.ts) cover the bottom corners; nothing critical may sit there
  level.map.forEach((r, y) => [...r].forEach((c, x) => {
    if ('SEgPR'.includes(c) && underTouchControls(x, y)) e(`'${c}' at ${x},${y} sits under the touch controls`);
  }));
  if (errs.length) return errs;

  const grid = new RoomGrid(level, difficulty);
  const dad = difficulty === 'dad';
  if (!dad && grid.dryer) e('dryer present off Dad');
  if (dad && index > 0 && !grid.dryer) e('Dad needs the dryer');
  // furniture: in bounds, on floor, never covering a start, an item or the goal
  level.furniture.forEach((f, i) => {
    if (f.x < 0 || f.y < 0 || f.x + f.w > COLS || f.y + f.h > ROWS) e(`furniture #${i} ${f.kind} out of bounds`);
    if (f.hideable !== HIDEABLE.includes(f.kind)) e(`furniture #${i} ${f.kind} hideable flag is wrong`);
    if (f.kind === 'door') {
      if (grid.char(f.x, f.y) !== 'E') e(`door #${i} is not on the E tile`);
      return;
    }
    for (let y = f.y; y < f.y + f.h; y++)
      for (let x = f.x; x < f.x + f.w; x++) {
        const c = grid.char(Math.floor(x), Math.floor(y));
        if (c === '#' || c === 'E') e(`furniture #${i} ${f.kind} covers a wall at ${x},${y}`);
        if (blocksSock(f) && 'SWDPRcbkgmz~x'.includes(c)) e(`solid furniture #${i} ${f.kind} covers '${c}' at ${x},${y}`);
        if (f.hideable && 'SWDPRgz'.includes(c)) e(`hideable #${i} ${f.kind} covers '${c}' at ${x},${y}`);
      }
  });
  if (level.goal === 'exit' && !level.furniture.some((f) => f.kind === 'door')) e('exit room needs a door piece on E');
  if (level.boss && grid.radiator < 0) e('boss room needs a radiator');

  // reachability for the sock with the goal open (door open, radiator cover broken)
  const open = new Geometry(grid, true, true);
  const onav = buildNav(open, SOCK.radius, 'sock');
  const field = distanceField(onav.pass, grid.start, undefined, onav.edges);
  const reach = (tx: number, ty: number) => Number.isFinite(field[ty * COLS + tx]!);
  for (const it of grid.items) if (!reach(it.tx, it.ty)) e(`item ${it.kind} at ${it.tx},${it.ty} is unreachable`);
  if (level.goal === 'exit') {
    const x = grid.exit!;
    if (!reach(x.tx, x.ty)) e('exit unreachable from S');
  } else {
    const p = grid.pair;
    if (!p) e('no pair for this difficulty');
    else {
      if (!reach(p.tx, p.ty)) e('pair unreachable from S');
      if (dad && level.boss) {
        // on Dad the pair is behind the radiator: unreachable until the boss breaks the cover
        const closed = new Geometry(grid, true, false);
        const cnav = buildNav(closed, SOCK.radius, 'sock');
        const f2 = distanceField(cnav.pass, grid.start, undefined, cnav.edges);
        if (Number.isFinite(f2[p.ty * COLS + p.tx]!)) e('Dad pair should be sealed behind the radiator');
      }
    }
  }
  // the exit is not enclosed while closed: some inner neighbour of E is reachable with the door shut
  if (grid.exit) {
    const shut = new Geometry(grid, false, false);
    const snav = buildNav(shut, SOCK.radius, 'sock');
    const f3 = distanceField(snav.pass, grid.start, undefined, snav.edges);
    const { tx, ty } = grid.exit;
    const ok = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => Number.isFinite(f3[(ty + dy!) * COLS + tx + dx!] ?? Infinity));
    if (!ok) e('the exit door is enclosed');
    const key = grid.items.find((i) => i.kind === 'pick');
    if (key && !Number.isFinite(f3[key.ty * COLS + key.tx]!)) e('the key item is unreachable with the door shut');
  }
  // the machines can reach the sock's start area
  const shut = new Geometry(grid, false, false);
  const wr = level.boss ? BOSS.radius : WASHER.radius;
  const wnav = buildNav(shut, wr, 'machine');
  const wpass = wnav.pass;
  const near = (t: { tx: number; ty: number }) => {
    for (let r = 0; r < 4; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) if (wpass[(t.ty + dy) * COLS + t.tx + dx]) return { tx: t.tx + dx, ty: t.ty + dy };
    return null;
  };
  const target = near(grid.start);
  if (!wpass[grid.washer.ty * COLS + grid.washer.tx]) e('the washer cannot stand on W');
  if (!target || !astar(wpass, grid.washer, target, undefined, wnav.edges)) e('the washer has no path to the sock');
  if (grid.dryer) {
    const dnav = buildNav(shut, WASHER.radius, 'machine');
    const dpass = dnav.pass;
    if (!dpass[grid.dryer.ty * COLS + grid.dryer.tx]) e('the dryer cannot stand on D');
    const t2 = near(grid.start);
    if (!t2 || !astar(dpass, grid.dryer, t2, undefined, dnav.edges)) e('the dryer has no path to the sock');
  }
  if (level.boss && grid.radiator >= 0) {
    // the boss must be able to stand in front of the radiator to charge it
    const r = grid.furniture[grid.radiator]!;
    let front = false;
    for (let x = r.x; x < r.x + r.w; x++) for (let dy = 1; dy <= 3; dy++) if (wpass[(r.y - dy) * COLS + x]) front = true;
    if (!front) e('the boss cannot get in front of the radiator');
  }
  return errs;
}
