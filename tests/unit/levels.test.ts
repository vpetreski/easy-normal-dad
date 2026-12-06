import { describe, expect, it } from 'vitest';
import { LEVELS } from '../../src/levels';
import { validateLevel } from '../../src/levels/validate';

describe('levels', () => {
  it('has five rooms with unique ids in the designed order', () => {
    expect(LEVELS.map((l) => l.id)).toEqual(['laundry', 'hallway', 'kids', 'office', 'spin']);
    expect(LEVELS.map((l) => l.theme)).toEqual(['laundry', 'hallway', 'kids', 'office', 'spin']);
    expect(LEVELS[4]!.boss).toBe(true);
    expect(LEVELS[4]!.goal).toBe('pair');
  });
  for (const [i, level] of LEVELS.entries())
    for (const d of ['easy', 'normal', 'dad'] as const)
      it(`${level.id} is valid on ${d}`, () => expect(validateLevel(level, i, d)).toEqual([]));
  it('has names and taglines in both languages', () => {
    for (const l of LEVELS) for (const lang of ['en', 'es'] as const) {
      expect(l.name[lang].length).toBeGreaterThan(2);
      expect(l.tagline[lang].length).toBeGreaterThan(2);
    }
  });
});
