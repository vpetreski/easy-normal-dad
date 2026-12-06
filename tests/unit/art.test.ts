import { describe, expect, it } from 'vitest';
import type { FurnitureKind, LightDef } from '../../src/contracts';
import { ROOM_X, ROOM_Y, TILE } from '../../src/contracts';
import { art, FURNITURE_KINDS, PARTICLE_CAP, PARTICLE_KINDS, ParticlePool } from '../../src/art/index';
import { luminance, mix, parseColor, rgba, shade, toHex } from '../../src/art/color';
import { wallsKey } from '../../src/art/floor';
import { flickerAt, lightPx } from '../../src/art/lighting';
import { hash, scaleBucket, wobble } from '../../src/art/util';

describe('art module', () => {
  it('imports in Node without touching the DOM and exposes the full ArtApi', () => {
    expect(typeof document).toBe('undefined');
    for (const k of ['drawFloor', 'drawFurniture', 'drawSock', 'drawMachine', 'drawPickup', 'drawLighting', 'drawFilmLook', 'drawClapperboard', 'createParticles'] as const) {
      expect(typeof art[k]).toBe('function');
    }
  });

  it('draws every FurnitureKind', () => {
    const all: FurnitureKind[] = [
      'washer-idle', 'dryer-idle', 'laundry-basket', 'shelf', 'cabinet', 'bed', 'couch', 'desk', 'office-chair', 'bookshelf', 'toy-box',
      'plant', 'rug', 'radiator', 'shoe-rack', 'ironing-board', 'monitor-desk', 'pizza-box', 'duvet-booth', 'lamp', 'door',
    ];
    expect([...FURNITURE_KINDS].sort()).toEqual([...all].sort());
  });
});

describe('colour helpers', () => {
  it('parses hex and rgb forms', () => {
    expect(parseColor('#fff')).toEqual([255, 255, 255, 1]);
    expect(parseColor('#ff8000')).toEqual([255, 128, 0, 1]);
    expect(parseColor('#00000080')[3]).toBeCloseTo(0.5, 2);
    expect(parseColor('rgba(10, 20, 30, 0.25)')).toEqual([10, 20, 30, 0.25]);
    expect(parseColor('nonsense')).toEqual([0, 0, 0, 1]);
  });

  it('mixes, shades and formats', () => {
    expect(mix('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mix('#ff0000', '#0000ff', 0)).toBe('#ff0000');
    expect(shade('#808080', 1)).toBe('#ffffff');
    expect(luminance(shade('#ff7db5', -0.4))).toBeLessThan(luminance('#ff7db5'));
    expect(luminance(shade('#ff7db5', 0.4))).toBeGreaterThan(luminance('#ff7db5'));
    expect(rgba('#ff8000', 0.5)).toBe('rgba(255,128,0,0.5)');
    expect(rgba('#ff8000', 2)).toBe('rgba(255,128,0,1)');
    expect(toHex([300, -5, 16, 1])).toBe('#ff0010');
  });

  it('memoises: the same call returns the same string', () => {
    expect(shade('#123456', -0.3)).toBe(shade('#123456', -0.3));
  });
});

describe('particle pool', () => {
  it('caps at 600 and recycles slots when full', () => {
    const p = new ParticlePool();
    expect(PARTICLE_CAP).toBe(600);
    p.emit('confetti', 0, 0, 450);
    p.emit('suds', 10, 10, 450);
    expect(p.count).toBe(600);
    // recycled slots hold the newest kind
    let suds = 0;
    for (let i = 0; i < p.count; i++) if (p.peek(i)?.kind === 'suds') suds++;
    expect(suds).toBe(450);
  });

  it('emits every kind and expires particles by their lifetime', () => {
    const p = new ParticlePool();
    for (const k of PARTICLE_KINDS) p.emit(k, 100, 100, 5, { speed: 50, spread: Math.PI, angle: 0 });
    expect(p.count).toBe(PARTICLE_KINDS.length * 5);
    p.update(0.2);
    expect(p.count).toBeGreaterThan(0);
    for (let i = 0; i < 200; i++) p.update(1 / 60);
    expect(p.count).toBe(0);
  });

  it('moves particles and keeps them alive within their life', () => {
    const p = new ParticlePool();
    p.emit('water', 0, 0, 1, { speed: 100, spread: 0, angle: 0 });
    const before = p.peek(0)!;
    p.update(0.05);
    const after = p.peek(0)!;
    expect(after.x).toBeGreaterThan(before.x);
    expect(after.age).toBeCloseTo(0.05, 5);
    expect(after.age).toBeLessThan(after.life);
  });

  it('clears, ignores bad input and caps a single huge emit', () => {
    const p = art.createParticles();
    p.emit('heart', 0, 0, 10_000);
    expect(p.count).toBe(600);
    p.clear();
    expect(p.count).toBe(0);
    p.emit('dust', 0, 0, -3);
    p.update(0);
    expect(p.count).toBe(0);
  });
});

describe('lighting and caches', () => {
  const lamp: LightDef = { x: 2.5, y: 3.5, radius: 4, color: '#ffc46b', intensity: 0.8, kind: 'lamp' };

  it('maps light tile coordinates to design px', () => {
    expect(lightPx(lamp)).toEqual({ x: ROOM_X + 2.5 * TILE, y: ROOM_Y + 3.5 * TILE });
  });

  it('keeps flicker within [0, intensity]', () => {
    expect(flickerAt(lamp, 1)).toBe(0.8);
    const f = { ...lamp, flicker: 1 };
    for (let t = 0; t < 20; t += 0.37) {
      const v = flickerAt(f, t);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(0.8);
    }
  });

  it('keys a walls grid by content, cached per array', () => {
    const a = [[true, false], [false, true]];
    const b = [[true, false], [false, true]];
    expect(wallsKey(a)).toBe('10/01');
    expect(wallsKey(a)).toBe(wallsKey(b));
    expect(wallsKey([[false]])).not.toBe(wallsKey(a));
  });

  it('quantises raster scales and hashes deterministically', () => {
    expect(scaleBucket(1)).toBe(1);
    expect(scaleBucket(1.1)).toBe(1.25);
    expect(scaleBucket(9)).toBe(3);
    expect(scaleBucket(0.1)).toBe(0.5);
    expect(hash(42)).toBe(hash(42));
    expect(hash(42)).toBeGreaterThanOrEqual(0);
    expect(hash(42)).toBeLessThan(1);
    expect(Math.abs(wobble(3.3, 1))).toBeLessThanOrEqual(1);
  });
});
