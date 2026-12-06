// Small helpers the scenes share.
import type { InputFrame } from '../contracts';

export type Device = InputFrame['device'];

/** Best first guess before any input arrives: a coarse pointer means a phone or tablet. */
export function initialDevice(): Device {
  try {
    if (typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches) return 'touch';
  } catch {
    /* no matchMedia */
  }
  return 'keyboard';
}

/** Track the latest device from the input frames. */
export function trackDevice(current: Device, input: InputFrame): Device {
  return input.anyPressed || input.tap ? input.device : current;
}

const SEEN_KEY = 'end.seenIntro';

export function hasSeenIntro(): boolean {
  try {
    return globalThis.localStorage?.getItem(SEEN_KEY) === '1';
  } catch {
    return false;
  }
}

export function markIntroSeen(): void {
  try {
    globalThis.localStorage?.setItem(SEEN_KEY, '1');
  } catch {
    /* private mode */
  }
}
