// UI-only input the InputFrame does not carry: the mouse position (hover states) and the digit keys 1/2/3
// (permission prompt options). Installed lazily on first use, browser only; harmless in tests.
import type { Vec2 } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';

let installed = false;
let pos: Vec2 | null = null;
let serial = 0;
const digits: number[] = [];

export function installUiInput(): void {
  if (installed || typeof window === 'undefined' || typeof document === 'undefined') return;
  installed = true;
  window.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    const c = document.getElementById('game');
    if (!c) return;
    const r = c.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) return;
    pos = { x: ((e.clientX - r.left) / r.width) * VIEW_W, y: ((e.clientY - r.top) / r.height) * VIEW_H };
    serial++;
  });
  window.addEventListener('keydown', (e) => {
    const m = /^(?:Digit|Numpad)([1-3])$/.exec(e.code);
    if (m) {
      digits.push(Number(m[1]));
      if (digits.length > 4) digits.shift();
    }
  });
}

/** The mouse in design pixels (null until it moves) and a counter that bumps on every move. */
export function mouse(): { pos: Vec2 | null; serial: number } {
  installUiInput();
  return { pos, serial };
}

/** Take the oldest digit key (1..3) pressed since the last call. */
export function takeDigit(): number | null {
  installUiInput();
  return digits.shift() ?? null;
}

/** Forget queued digits (a prompt opening should not answer itself from an old key press). */
export function clearDigits(): void {
  digits.length = 0;
}
