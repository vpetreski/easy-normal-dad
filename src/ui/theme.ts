// Colours, fonts and the two accessibility switches (high contrast, reduced motion) the whole UI reads.
// Scenes call syncTheme(s.settings) at the top of render so every widget draws in the current mode.
import type { Settings } from '../contracts';

export const FONT_DISPLAY = 'Fredoka, system-ui, sans-serif';
export const FONT_MONO = '"JetBrains Mono", ui-monospace, Menlo, monospace';

export const C = {
  bg: '#0b0a10',
  bg2: '#17121f',
  night: '#1b1530',
  panel: '#1f1a2b',
  panelHi: '#2b2340',
  ink: '#fff4e6',
  dim: '#c4b8d4',
  faint: '#8d82a0',
  pink: '#ff7fbf',
  pinkHi: '#ffb3d9',
  pinkDeep: '#d9468f',
  yellow: '#ffd34d',
  orange: '#e08a5f', // Claude-ish terracotta for the terminal spinner and boxes
  mint: '#6fe3c1',
  blue: '#7cc4ff',
  red: '#ff5d6c',
  green: '#7ee787',
  greenBg: 'rgba(46, 160, 67, 0.22)',
  redBg: 'rgba(248, 81, 73, 0.18)',
  term: '#13111a',
  termBar: '#221d2e',
  outline: '#0b0a10',
  focus: '#ffd34d',
} as const;

export const DIFF_COLOR = { easy: C.mint, normal: C.yellow, dad: C.pink } as const;

let hc = false;
let rm = false;

/** Copy the accessibility settings into the UI module (call once per frame from render). */
export function syncTheme(s: Pick<Settings, 'highContrast' | 'reducedMotion'>): void {
  hc = !!s.highContrast;
  rm = !!s.reducedMotion;
}

export const highContrast = (): boolean => hc;
export const reducedMotion = (): boolean => rm;

/** Secondary text: brighter in high contrast. */
export const dimInk = (): string => (hc ? '#f1ebfa' : C.dim);
export const faintInk = (): string => (hc ? '#d8d0e6' : C.faint);
/** Panel fill: opaque and darker in high contrast. */
export const panelFill = (alpha = 0.94): string => (hc ? '#08070c' : `rgba(31, 26, 43, ${alpha})`);
export const panelBorder = (): string => (hc ? '#ffffff' : 'rgba(255, 244, 230, 0.16)');
export const borderWidth = (): number => (hc ? 3 : 2);
