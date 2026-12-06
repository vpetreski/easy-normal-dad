import type { Furniture, FurnitureKind } from '../contracts';

const HIDEABLE: ReadonlySet<FurnitureKind> = new Set(['bed', 'couch', 'desk', 'duvet-booth', 'laundry-basket']);
const WALKABLE: ReadonlySet<FurnitureKind> = new Set(['rug', 'door']);

/** A piece of furniture in tiles. Hideable pieces are solid for machines; the sock slides under them. */
export function f(kind: FurnitureKind, x: number, y: number, w = 1, h = 1, rot?: Furniture['rot']): Furniture {
  const piece: Furniture = { kind, x, y, w, h, solid: !WALKABLE.has(kind), hideable: HIDEABLE.has(kind) };
  if (rot !== undefined) piece.rot = rot;
  return piece;
}

/** Warm and cold light colours used across the rooms. */
export const WARM = '#ffcf8a';
export const AMBER = '#ffb45e';
export const COLD = '#bcd8ff';
export const MOON = '#9fb8ff';
export const SCREEN = '#7fd4ff';
