// UI-only input the InputFrame does not carry: the pointer position and whether it is held (hover states and
// dragging sliders with a finger or the mouse), the digit keys 1/2/3 (permission prompt options) and the L key
// (switch language anywhere). Installed lazily on first use, browser only; harmless in tests.
import type { Services, Vec2 } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';
import { isChord } from '../engine/input';

let installed = false;
let mousePos: Vec2 | null = null;
let mouseSerial = 0;
const ptr = { pos: null as Vec2 | null, down: false, serial: 0, id: -1 };
const digits: number[] = [];
let langPresses = 0;

function toDesign(e: PointerEvent): Vec2 | null {
  const c = document.getElementById('game');
  if (!c) return null;
  const r = c.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return { x: ((e.clientX - r.left) / r.width) * VIEW_W, y: ((e.clientY - r.top) / r.height) * VIEW_H };
}

export function installUiInput(): void {
  if (installed || typeof window === 'undefined' || typeof document === 'undefined') return;
  installed = true;
  window.addEventListener('pointerdown', (e) => {
    const p = toDesign(e);
    if (!p) return;
    ptr.pos = p;
    ptr.down = true;
    ptr.id = e.pointerId;
    ptr.serial++;
  });
  window.addEventListener('pointermove', (e) => {
    const p = toDesign(e);
    if (!p) return;
    if (e.pointerType === 'mouse') {
      mousePos = p;
      mouseSerial++;
    }
    if (!ptr.down || e.pointerId === ptr.id || e.pointerType === 'mouse') {
      ptr.pos = p;
      ptr.serial++;
    }
  });
  const up = (e: PointerEvent) => {
    if (e.pointerId === ptr.id || e.pointerType === 'mouse') {
      ptr.down = false;
      ptr.serial++;
    }
  };
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  window.addEventListener('keydown', (e) => {
    if (isChord(e)) return;
    const m = /^(?:Digit|Numpad)([1-3])$/.exec(e.code);
    if (m) {
      digits.push(Number(m[1]));
      if (digits.length > 4) digits.shift();
    }
    if (e.code === 'KeyL' && !e.repeat) langPresses++;
  });
}

/** The mouse in design pixels (null until it moves) and a counter that bumps on every move. */
export function mouse(): { pos: Vec2 | null; serial: number } {
  installUiInput();
  return { pos: mousePos, serial: mouseSerial };
}

/** The latest pointer of any kind (mouse, finger, pen): position, held, and a counter that bumps on change. */
export function pointer(): { pos: Vec2 | null; down: boolean; serial: number } {
  installUiInput();
  return { pos: ptr.pos, down: ptr.down, serial: ptr.serial };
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

/** Switch EN ⇄ ES now (saved, applies everywhere on the next frame). */
export function toggleLang(s: Services): void {
  s.saveSettings({ lang: s.settings.lang === 'en' ? 'es' : 'en' });
  s.audio.sfx('uiSelect');
}

/**
 * Apply pending L presses. Called by the scenes, the pause menu and the HUD, so L works everywhere. Returns true
 * when L was pressed since the last call (callers ignore that frame's "any key", so L never skips or starts).
 */
export function langShortcut(s: Services): boolean {
  installUiInput();
  const n = langPresses;
  if (n % 2 === 1) toggleLang(s);
  langPresses = 0;
  return n > 0;
}
