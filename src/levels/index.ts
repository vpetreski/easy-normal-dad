// STUB — replaced by the gameplay module (G3): five rooms, data only.
import type { LevelDef } from '../contracts';

const row = (s: string) => s.padEnd(26, '.').slice(0, 26);
const wall = '#'.repeat(26);

export const LEVELS: LevelDef[] = [
  {
    id: 'laundry',
    name: { en: 'The Laundry Room', es: 'El cuarto de lavado' },
    tagline: { en: 'Where it all began.', es: 'Donde todo empezó.' },
    theme: 'laundry',
    map: [wall, ...Array.from({ length: 12 }, (_, i) => '#' + row(i === 5 ? '..S.........c.......W...' : '').slice(0, 24) + '#'), wall],
    furniture: [],
    lights: [],
    music: 'laundry',
    darkness: { easy: 0.2, normal: 0.4, dad: 0.6 },
    goal: 'exit',
    machineSpeed: { easy: 0.8, normal: 1, dad: 1.35 },
    par: 60,
  },
];
