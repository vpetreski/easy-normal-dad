// Fixtures for the gameplay unit tests (tests/unit/game*.test.ts): tiny levels and inputs.
import type { Furniture, InputFrame, LevelDef } from '../contracts';
import { emptyInput } from './bot';

/** A level from a map and furniture; 14 rows of 26 chars, padded with walls. */
export function testLevel(map: string[], furniture: Furniture[] = [], extra: Partial<LevelDef> = {}): LevelDef {
  const rows = map.map((r) => r.padEnd(26, '#').slice(0, 26));
  while (rows.length < 14) rows.push('#'.repeat(26));
  return {
    id: 'test', name: { en: 'Test', es: 'Prueba' }, tagline: { en: 't', es: 't' }, theme: 'laundry',
    map: rows, furniture, lights: [], music: 'laundry', darkness: { easy: 0, normal: 0, dad: 0 },
    goal: 'exit', machineSpeed: { easy: 1, normal: 1, dad: 1 }, par: 60, ...extra,
  };
}

export const OPEN = [
  '##########################',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '#........................#',
  '##########################',
];

/** Put characters into a copy of a map at (x, y). */
export function put(map: string[], marks: [number, number, string][]): string[] {
  const rows = map.map((r) => [...r]);
  for (const [x, y, c] of marks) rows[y]![x] = c;
  return rows.map((r) => r.join(''));
}

export const furn = (kind: Furniture['kind'], x: number, y: number, w = 1, h = 1, hideable = false, solid = true): Furniture =>
  ({ kind, x, y, w, h, solid, hideable });

export const input = (over: Partial<InputFrame> = {}): InputFrame => ({ ...emptyInput(), ...over });
