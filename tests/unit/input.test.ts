// The device merge in src/engine/input.ts, driven with synthetic DOM-like events (Vitest runs in Node).
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Input } from '../../src/engine/input';

type Listener = (e: unknown) => void;

/** A minimal event target standing in for window and the canvas. */
class FakeTarget {
  private map = new Map<string, Listener[]>();
  addEventListener(type: string, fn: Listener): void {
    this.map.set(type, [...(this.map.get(type) ?? []), fn]);
  }
  removeEventListener(): void {}
  fire(type: string, e: Record<string, unknown> = {}): void {
    for (const fn of this.map.get(type) ?? []) fn({ preventDefault() {}, ...e });
  }
}

const g = globalThis as unknown as Record<string, unknown>;
let win: FakeTarget;
let canvas: FakeTarget;
let saved: Record<string, unknown>;

beforeEach(() => {
  win = new FakeTarget();
  canvas = new FakeTarget();
  saved = { addEventListener: g.addEventListener, removeEventListener: g.removeEventListener };
  g.addEventListener = win.addEventListener.bind(win);
  g.removeEventListener = win.removeEventListener.bind(win);
});

afterEach(() => {
  g.addEventListener = saved.addEventListener;
  g.removeEventListener = saved.removeEventListener;
});

const make = () => new Input(canvas as unknown as HTMLElement, (x, y) => ({ x, y }));
const key = (code: string) => {
  win.fire('keydown', { code });
  win.fire('keyup', { code });
};
const touchDown = (x: number, y: number, id = 1) => canvas.fire('pointerdown', { clientX: x, clientY: y, pointerId: id, pointerType: 'touch' });

describe('Input: yes comes only from Y, Enter and pad Y', () => {
  it('Space and Shift dash (and confirm) but never say yes', () => {
    const inp = make();
    key('Space');
    let f = inp.frame();
    expect(f.dashPressed).toBe(true);
    expect(f.yesPressed).toBe(false);
    key('ShiftLeft');
    f = inp.frame();
    expect(f.dashPressed).toBe(true);
    expect(f.yesPressed).toBe(false);
  });

  it('Y is yes without confirm (it cannot activate a focused "No"); Enter is confirm and yes', () => {
    const inp = make();
    key('KeyY');
    let f = inp.frame();
    expect(f.yesPressed).toBe(true);
    expect(f.confirmPressed).toBe(false);
    key('Enter');
    f = inp.frame();
    expect(f.yesPressed).toBe(true);
    expect(f.confirmPressed).toBe(true);
    key('KeyN');
    expect(inp.frame().noPressed).toBe(true);
  });
});

describe('Input: gestures unlock audio on every activation event iOS accepts', () => {
  it('calls onGesture on keydown, pointerdown, pointerup, touchend and click', () => {
    const inp = make();
    const seen: number[] = [];
    let n = 0;
    inp.onGesture = () => seen.push(++n);
    win.fire('keydown', { code: 'KeyQ' });
    touchDown(100, 100);
    canvas.fire('pointerup', { pointerId: 1 });
    win.fire('touchend');
    win.fire('click');
    expect(seen).toHaveLength(5);
  });
});

describe('Input: touch', () => {
  it('a tap on the right of the screen dashes, unless it lands on a prompt answer', () => {
    const inp = make();
    touchDown(1000, 400);
    let f = inp.frame();
    expect(f.dashPressed).toBe(true);
    canvas.fire('pointerup', { pointerId: 1 });
    inp.frame();
    inp.suppressDashFor([{ x: 900, y: 600, w: 300, h: 84 }]);
    touchDown(1000, 640, 2);
    f = inp.frame();
    expect(f.dashPressed).toBe(false);
    expect(f.dash).toBe(false);
    expect(f.tap).toEqual({ x: 1000, y: 640 });
    expect(inp.touch.stick).toBeNull();
    inp.suppressDashFor(null);
    expect(inp.touch.noDash).toBeUndefined();
  });

  it('losing focus releases the stick and the dash button', () => {
    const inp = make();
    touchDown(200, 500, 1);
    canvas.fire('pointermove', { clientX: 260, clientY: 500, pointerId: 1 });
    touchDown(1100, 600, 2);
    let f = inp.frame();
    expect(f.dash).toBe(true);
    expect(f.move.x).toBeGreaterThan(0.5);
    win.fire('blur');
    f = inp.frame();
    expect(f.dash).toBe(false);
    expect(f.move).toEqual({ x: 0, y: 0 });
    expect(inp.touch.stick).toBeNull();
    expect(inp.touch.dashDown).toBe(false);
  });
});
