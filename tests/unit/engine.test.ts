import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/engine/rng';
import { angleDiff, circleRectPush, clamp, damp } from '../../src/engine/math';

describe('Rng', () => {
  it('is deterministic for a seed', () => {
    const a = new Rng(42), b = new Rng(42);
    const xs = Array.from({ length: 5 }, () => a.next());
    expect(Array.from({ length: 5 }, () => b.next())).toEqual(xs);
    for (const x of xs) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('math', () => {
  it('clamps', () => expect(clamp(5, 0, 3)).toBe(3));
  it('wraps angle differences', () => expect(angleDiff(Math.PI * 0.9, -Math.PI * 0.9)).toBeCloseTo(Math.PI * 0.2));
  it('damps toward the target', () => expect(damp(0, 10, 0.1, 1)).toBeGreaterThan(9.99));
  it('pushes a circle out of a rect', () => {
    const push = circleRectPush(5, 12, 4, { x: 0, y: 0, w: 10, h: 10 });
    expect(push).not.toBeNull();
    expect(push!.y).toBeCloseTo(2);
    expect(circleRectPush(50, 50, 4, { x: 0, y: 0, w: 10, h: 10 })).toBeNull();
  });
});
