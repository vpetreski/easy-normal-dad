import type { InputFrame, Rect, TouchView, Vec2 } from '../contracts';
import { VIEW_H, VIEW_W } from '../contracts';

const KEYMAP: Record<string, string> = {
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  Space: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
  Enter: 'confirm', NumpadEnter: 'confirm',
  Escape: 'back', Backspace: 'back',
  KeyP: 'pause', KeyY: 'yes', KeyN: 'no',
};

type Btn = 'up' | 'down' | 'left' | 'right' | 'dash' | 'confirm' | 'back' | 'pause' | 'yes' | 'no';

/**
 * True while Cmd, Ctrl or Alt is down: the key is a browser or system shortcut (Cmd+S, Ctrl+D), not a move. macOS
 * also sends no keyup for a key released under Cmd, so holding it would never end.
 */
export const isChord = (e: Pick<KeyboardEvent, 'metaKey' | 'ctrlKey' | 'altKey'>): boolean =>
  e.metaKey || e.ctrlKey || e.altKey;

/**
 * Merges keyboard, gamepad and touch into one InputFrame per fixed step.
 * Edges ("pressed") are latched between steps so a quick tap is never lost between two updates.
 */
export class Input {
  private held = new Set<Btn>();
  private edges = new Set<Btn>();
  private any = false;
  private tap: Vec2 | null = null;
  private device: InputFrame['device'] = 'keyboard';
  private padPrev = new Set<Btn>();
  private override: Partial<InputFrame> | null = null;
  private stickId: number | null = null;
  private dashId: number | null = null;
  readonly touch: TouchView = {
    enabled: false,
    stick: null,
    dashDown: false,
    dashCenter: { x: VIEW_W - 130, y: VIEW_H - 130 },
    dashRadius: 74,
    pauseCenter: { x: VIEW_W - 42, y: 34 },
    pauseRadius: 28,
  };
  /**
   * Called on every user activation (keydown, pointerdown, pointerup, touchend, click, a pad button) so the app can
   * unlock audio inside the gesture handler; iOS Safari counts touchend/pointerup/click/keydown as activation.
   */
  onGesture: (() => void) | null = null;

  constructor(target: HTMLElement, private readonly toDesign: (x: number, y: number) => Vec2) {
    addEventListener('keydown', (e) => {
      if (isChord(e)) {
        this.release(); // a direction already held: its keyup may never come
        return;
      }
      const b = KEYMAP[e.code] as Btn | undefined;
      this.device = 'keyboard';
      this.any = true;
      this.gesture();
      if (b) {
        if (!this.held.has(b)) this.edges.add(b);
        this.held.add(b);
        // Enter is confirm and also yes (prompts); Y is only yes, so it can never activate a focused "No"
        if (b === 'confirm') this.edges.add('yes');
        e.preventDefault();
      }
    });
    addEventListener('keyup', (e) => {
      const b = KEYMAP[e.code] as Btn | undefined;
      if (b) this.held.delete(b);
    });
    addEventListener('blur', () => this.release());
    target.addEventListener('pointerdown', (e) => this.pointerDown(e), { passive: false });
    target.addEventListener('pointermove', (e) => this.pointerMove(e), { passive: false });
    target.addEventListener('pointerup', (e) => {
      this.gesture();
      this.pointerUp(e);
    });
    target.addEventListener('pointercancel', (e) => this.pointerUp(e));
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('touchend', () => this.gesture(), { passive: true });
    addEventListener('click', () => this.gesture());
  }

  /**
   * Taps inside these rects (design px) never dash or grab the stick: the game scene passes the open prompt's answer
   * buttons, so a tap on "Yes" on the right of the screen answers without dashing. null = none.
   */
  suppressDashFor(rects: Rect[] | null): void {
    this.touch.noDash = rects && rects.length ? rects.map((r) => ({ ...r })) : undefined;
  }

  /** Focus lost or a shortcut pressed: let go of every held key, the stick and the dash button. */
  private release(): void {
    this.held.clear();
    this.stickId = null;
    this.dashId = null;
    this.touch.stick = null;
    this.touch.dashDown = false;
  }

  private gesture(): void {
    this.onGesture?.();
  }

  private pointerDown(e: PointerEvent): void {
    e.preventDefault();
    this.gesture();
    this.any = true;
    const p = this.toDesign(e.clientX, e.clientY);
    this.tap = p;
    if (e.pointerType === 'mouse') {
      this.device = 'keyboard';
      return;
    }
    this.device = 'touch';
    this.touch.enabled = true;
    const t = this.touch;
    if (Math.hypot(p.x - t.pauseCenter.x, p.y - t.pauseCenter.y) < t.pauseRadius + 22) {
      this.edges.add('pause');
      return;
    }
    // a tap on an open prompt's answer is only a tap
    if (t.noDash?.some((r) => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h)) return;
    if (Math.hypot(p.x - t.dashCenter.x, p.y - t.dashCenter.y) < t.dashRadius + 24 || p.x > VIEW_W * 0.6) {
      this.dashId = e.pointerId;
      t.dashDown = true;
      this.edges.add('dash');
      this.held.add('dash');
      return;
    }
    if (p.x < VIEW_W * 0.6 && this.stickId === null) {
      this.stickId = e.pointerId;
      t.stick = { origin: p, knob: p };
    }
  }

  private pointerMove(e: PointerEvent): void {
    if (e.pointerId !== this.stickId || !this.touch.stick) return;
    e.preventDefault();
    const p = this.toDesign(e.clientX, e.clientY);
    const o = this.touch.stick.origin;
    const dx = p.x - o.x, dy = p.y - o.y, d = Math.hypot(dx, dy), max = 70;
    this.touch.stick.knob = d > max ? { x: o.x + (dx / d) * max, y: o.y + (dy / d) * max } : p;
  }

  private pointerUp(e: PointerEvent): void {
    if (e.pointerId === this.stickId) {
      this.stickId = null;
      this.touch.stick = null;
    }
    if (e.pointerId === this.dashId) {
      this.dashId = null;
      this.touch.dashDown = false;
      this.held.delete('dash');
    }
  }

  private pollGamepad(): { move: Vec2; held: Set<Btn> } {
    const held = new Set<Btn>();
    const move = { x: 0, y: 0 };
    const pads = typeof navigator !== 'undefined' && navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      const ax = pad.axes[0] ?? 0, ay = pad.axes[1] ?? 0;
      if (Math.hypot(ax, ay) > 0.2) {
        move.x = ax;
        move.y = ay;
      }
      const b = (i: number) => pad.buttons[i]?.pressed ?? false;
      if (b(12)) held.add('up');
      if (b(13)) held.add('down');
      if (b(14)) held.add('left');
      if (b(15)) held.add('right');
      if (b(0)) { held.add('dash'); held.add('confirm'); }
      if (b(1)) held.add('back');
      if (b(3)) held.add('yes');
      if (b(2)) held.add('no');
      if (b(9)) held.add('pause');
      break;
    }
    return { move, held };
  }

  /** Build this step's frame and clear the latched edges. */
  frame(): InputFrame {
    const pad = this.pollGamepad();
    for (const b of pad.held) {
      if (!this.padPrev.has(b)) {
        this.edges.add(b);
        this.any = true;
        this.device = 'gamepad';
        this.gesture();
      }
    }
    this.padPrev = pad.held;
    const h = (b: Btn) => this.held.has(b) || pad.held.has(b);
    let mx = (h('right') ? 1 : 0) - (h('left') ? 1 : 0);
    let my = (h('down') ? 1 : 0) - (h('up') ? 1 : 0);
    if (pad.move.x || pad.move.y) {
      mx = pad.move.x;
      my = pad.move.y;
    }
    if (this.touch.stick) {
      const { origin: o, knob: k } = this.touch.stick;
      const dx = (k.x - o.x) / 70, dy = (k.y - o.y) / 70;
      if (Math.hypot(dx, dy) > 0.15) {
        mx = dx;
        my = dy;
      }
    }
    const l = Math.hypot(mx, my);
    if (l > 1) {
      mx /= l;
      my /= l;
    }
    const e = (b: Btn) => this.edges.has(b);
    const f: InputFrame = {
      move: { x: mx, y: my },
      dash: h('dash'),
      dashPressed: e('dash'),
      confirmPressed: e('confirm') || e('dash') && this.device !== 'touch',
      backPressed: e('back'),
      pausePressed: e('pause'),
      // only Y, Enter and pad Y: never Space, Shift or pad A (dash), so dashing cannot answer a prompt
      yesPressed: e('yes'),
      noPressed: e('no'),
      upPressed: e('up'),
      downPressed: e('down'),
      leftPressed: e('left'),
      rightPressed: e('right'),
      anyPressed: this.any,
      tap: this.tap,
      device: this.device,
    };
    this.edges.clear();
    this.any = false;
    this.tap = null;
    if (this.override) return { ...f, ...this.override, move: this.override.move ?? f.move };
    return f;
  }

  setOverride(o: Partial<InputFrame> | null): void {
    this.override = o;
  }
}

export const emptyInput = (): InputFrame => ({
  move: { x: 0, y: 0 }, dash: false, dashPressed: false, confirmPressed: false, backPressed: false,
  pausePressed: false, yesPressed: false, noPressed: false, upPressed: false, downPressed: false,
  leftPressed: false, rightPressed: false, anyPressed: false, tap: null, device: 'keyboard',
});
