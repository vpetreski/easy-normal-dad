import type { LevelDef } from '../contracts';
import { AMBER, MOON, f } from './util';

/** Room 5 — Spin Cycle: the boss at full rage; lure it into the radiator three times. */
export const spin: LevelDef = {
  id: 'spin',
  name: { en: 'Spin Cycle', es: 'Centrifugado' },
  tagline: { en: 'The machine remembers.', es: 'La lavadora se acuerda.' },
  theme: 'spin',
  map: [
    '##########################',
    '#........................#',
    '#.P.....c.........c......#',
    '#........................#',
    '#....##............##....#',
    '#....##.....W......##....#',
    '#.S...................D..#',
    '#........................#',
    '#....##............##....#',
    '#....##..c......k..##....#',
    '#........................#',
    '#........................#',
    '#.........#.R..#......m..#',
    '##########################',
  ],
  furniture: [
    f('radiator', 11, 11, 4, 1),
    f('shelf', 7, 1, 3, 1),
    f('dryer-idle', 24, 1),
    f('washer-idle', 23, 1),
    f('laundry-basket', 1, 10),
    f('laundry-basket', 24, 8),
    f('rug', 9, 6, 7, 3),
  ],
  lights: [
    { x: 12.5, y: 0.8, radius: 7, color: MOON, intensity: 0.7, kind: 'window' },
    { x: 13, y: 11.5, radius: 3.5, color: AMBER, intensity: 0.6, kind: 'lamp', flicker: 0.2 },
    { x: 2, y: 2, radius: 3, color: MOON, intensity: 0.4, kind: 'window' },
  ],
  music: 'boss',
  darkness: { easy: 0.45, normal: 0.62, dad: 0.82 },
  goal: 'pair',
  machineSpeed: { easy: 0.85, normal: 1, dad: 1.25 },
  boss: true,
  par: 100,
};
