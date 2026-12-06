import { describe, expect, it } from 'vitest';
import { TILE } from '../../src/contracts';
import { Geometry, RoomGrid, tileCenter } from '../../src/game/grid';
import type { MachineEvent, MachineWorld } from '../../src/game/machine';
import { createMachine, perceives, stepMachine } from '../../src/game/machine';
import { buildNav } from '../../src/game/path';
import { Room } from '../../src/game/room';
import { WASHER } from '../../src/game/tuning';
import { OPEN, furn, input, put, testLevel } from '../../src/game/testkit';

const DT = 1 / 60;

function world(map = OPEN, difficulty: 'easy' | 'normal' | 'dad' = 'normal') {
  const g = new RoomGrid(testLevel(map), difficulty);
  const geo = new Geometry(g);
  const events: MachineEvent[] = [];
  const w: MachineWorld = {
    geo, difficulty, speedMult: 1,
    sock: { x: 0, y: 0, vx: 0, vy: 0, hidden: false, lit: false },
    nav: buildNav(geo, WASHER.radius, 'machine'),
    emit: (e) => events.push(e),
  };
  return { w, events };
}

const run = (fn: () => void, seconds: number) => { for (let i = 0; i < Math.round(seconds / DT); i++) fn(); };
const types = (ev: MachineEvent[]) => ev.map((e) => e.type);

describe('washer FSM', () => {
  it('idle → patrol after the wake delay (when it sees nothing)', () => {
    const { w } = world();
    const m = createMachine('washer', tileCenter(12, 6), false);
    m.patrol = [tileCenter(4, 4), tileCenter(20, 10)];
    Object.assign(w.sock, { ...tileCenter(2, 12), hidden: true });
    run(() => stepMachine(m, w, DT, { asleep: false, wakeDelay: 1 }), 1.1);
    expect(m.state).toBe('patrol');
  });

  it('patrol → chase when the sock is in the cone; not when it is behind', () => {
    const { w, events } = world();
    const m = createMachine('washer', tileCenter(10, 6), false);
    m.state = 'patrol';
    m.angle = 0; // facing right
    Object.assign(w.sock, tileCenter(4, 6)); // behind it, 6 tiles away
    expect(perceives(m, w)).toBe(false);
    Object.assign(w.sock, tileCenter(15, 6)); // in front
    expect(perceives(m, w)).toBe(true);
    stepMachine(m, w, DT, { asleep: false, wakeDelay: 0 });
    expect(m.state).toBe('chase');
    expect(types(events)).toContain('alert');
  });

  it('a lit sock is seen from twice as far', () => {
    const { w } = world();
    const m = createMachine('washer', tileCenter(2, 6), false);
    m.state = 'patrol';
    m.angle = 0;
    Object.assign(w.sock, { x: m.x + WASHER.vision.normal.range * 1.5, y: m.y });
    expect(perceives(m, w)).toBe(false);
    w.sock.lit = true;
    expect(perceives(m, w)).toBe(true);
  });

  it('chase → charge → spin → thud → stunned → chase', () => {
    const { w, events } = world();
    const m = createMachine('washer', tileCenter(18, 6), false);
    m.state = 'chase';
    m.chargeCd = 0;
    m.angle = 0;
    Object.assign(w.sock, tileCenter(22, 6));
    stepMachine(m, w, DT, { asleep: false, wakeDelay: 0 });
    expect(m.state).toBe('charge');
    run(() => stepMachine(m, w, DT, { asleep: false, wakeDelay: 0 }), WASHER.telegraph.normal + 0.02);
    expect(m.state).toBe('spin');
    // the sock dodges; the washer spins into the right wall
    Object.assign(w.sock, { ...tileCenter(22, 11), hidden: true });
    let guard = 0;
    while ((m.state as string) === 'spin' && guard++ < 120) stepMachine(m, w, DT, { asleep: false, wakeDelay: 0 });
    expect(m.state).toBe('stunned');
    expect(types(events)).toEqual(expect.arrayContaining(['charge', 'spin', 'thud']));
    expect(m.x).toBeGreaterThan(23 * TILE);
    w.sock.hidden = false;
    Object.assign(w.sock, tileCenter(20, 6));
    run(() => stepMachine(m, w, DT, { asleep: false, wakeDelay: 0 }), WASHER.stunned + 0.05);
    // it faces the wall it hit, so it does not see the sock behind it: it goes looking
    expect(m.state).toBe('search');
  });

  it('chase → search when it loses the sock → sweep → patrol', () => {
    const { w, events } = world();
    const m = createMachine('washer', tileCenter(10, 6), false);
    m.patrol = [tileCenter(3, 3)];
    m.state = 'chase';
    m.angle = 0;
    Object.assign(w.sock, tileCenter(16, 6));
    stepMachine(m, w, DT, { asleep: false, wakeDelay: 0 });
    w.sock.hidden = true;
    run(() => stepMachine(m, w, DT, { asleep: false, wakeDelay: 0 }), WASHER.loseGrace + 0.1);
    expect(m.state).toBe('search');
    run(() => stepMachine(m, w, DT, { asleep: false, wakeDelay: 0 }), 12);
    expect(m.state).toBe('patrol');
    expect(types(events)).toContain('lose');
  });

  it('sleeps under the head massage and wakes to patrol', () => {
    const { w } = world();
    const m = createMachine('washer', tileCenter(10, 6), false);
    m.state = 'chase';
    stepMachine(m, w, DT, { asleep: true, wakeDelay: 0 });
    expect(m.state).toBe('asleep');
    Object.assign(w.sock, tileCenter(11, 6)); // right next to it: still asleep
    stepMachine(m, w, DT, { asleep: true, wakeDelay: 0 });
    expect(m.state).toBe('asleep');
    w.sock.hidden = true;
    stepMachine(m, w, DT, { asleep: false, wakeDelay: 0 });
    expect(m.state).toBe('patrol');
  });

  it('the dryer hears a moving sock all around but not a still one', () => {
    const { w } = world();
    const d = createMachine('dryer', tileCenter(10, 6), false);
    d.state = 'patrol';
    d.angle = 0;
    Object.assign(w.sock, { ...tileCenter(7, 6), vx: 0, vy: 0 }); // behind, still, 144 px
    expect(perceives(d, w)).toBe(true); // close enough to be seen all around
    Object.assign(w.sock, { ...tileCenter(6, 3), vx: 0, vy: 0 }); // 5 tiles, still
    expect(perceives(d, w)).toBe(false);
    w.sock.vx = 200;
    expect(perceives(d, w)).toBe(true);
  });

  it('on Dad a searching machine sniffs out a sock hidden right next to it', () => {
    const { w, events } = world(OPEN, 'dad');
    const m = createMachine('washer', tileCenter(10, 6), false);
    m.state = 'search';
    m.lastSeen = tileCenter(11, 6);
    Object.assign(w.sock, { ...tileCenter(11, 6), hidden: true });
    stepMachine(m, w, DT, { asleep: false, wakeDelay: 0 });
    expect(m.state).toBe('chase');
    expect(types(events)).toContain('flush');
  });
});

describe('the boss and the radiator', () => {
  const bossLevel = (difficulty: 'normal' | 'dad') => {
    const map = put(OPEN, [[3, 6, 'S'], [12, 3, 'W'], [3, 2, 'P'], [12, 12, 'R'], [11, 12, '#'], [13, 12, '#']]);
    return new Room({
      level: testLevel(map, [furn('radiator', 11, 11, 3, 1)], { goal: 'pair', boss: true }),
      levelIndex: 4, difficulty, seed: 7, take: 1,
    });
  };

  it('three charges into the radiator dent it and reveal the pair (Easy/Normal)', () => {
    const room = bossLevel('normal');
    expect(room.pairVisible).toBe(false);
    for (let hit = 1; hit <= 3; hit++) {
      const m = room.washer;
      Object.assign(m, { x: tileCenter(12, 7).x, y: tileCenter(12, 7).y, state: 'spin', stateT: 0, chargeDir: Math.PI / 2 });
      room.teleport(2, 2);
      for (let i = 0; i < 60 && m.state === 'spin'; i++) room.step(DT, input());
      expect(m.hits).toBe(hit);
    }
    expect(room.pairVisible).toBe(true);
    expect(room.washer.broken).toBe(true);
  });

  it('on Dad the third hit breaks the radiator cover and opens the way to the pair', () => {
    const room = bossLevel('dad');
    for (let hit = 1; hit <= 3; hit++) {
      const m = room.washer;
      Object.assign(m, { x: tileCenter(12, 7).x, y: tileCenter(12, 7).y, state: 'spin', stateT: 0, chargeDir: Math.PI / 2 });
      room.teleport(2, 2);
      for (let i = 0; i < 60 && m.state === 'spin'; i++) room.step(DT, input());
    }
    expect(room.radiatorBroken).toBe(true);
    expect(room.pairVisible).toBe(true);
    expect(room.washer.broken).toBe(false);
    expect(room.sockPassable[12 * 26 + 12]).toBe(true);
  });
});
