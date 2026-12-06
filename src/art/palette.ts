import type { RoomTheme } from '../contracts';

/** One cohesive palette per room theme. Every drawable tints from here. */
export interface ThemePalette {
  floorA: string;
  floorB: string;
  floorLine: string;
  wallTop: string;
  wallFace: string;
  wallPattern: string;
  skirting: string;
  wood: string;
  woodDark: string;
  fabric: string;
  fabricB: string;
  accent: string;
  accentB: string;
  metal: string;
  ink: string; // outline base
  ao: string; // ambient occlusion
}

export const PALETTES: Record<RoomTheme, ThemePalette> = {
  laundry: {
    floorA: '#d5ebe6', floorB: '#c4e0da', floorLine: '#9cc3bb',
    wallTop: '#5e7f86', wallFace: '#a9d8d0', wallPattern: '#8fc7be', skirting: '#f7f4ee',
    wood: '#d4a26a', woodDark: '#a8743f', fabric: '#ff9fb4', fabricB: '#7fc8f0',
    accent: '#3fb4ae', accentB: '#ffcf5a', metal: '#c9d2dc', ink: '#2f3a4c', ao: '#2a3f45',
  },
  hallway: {
    floorA: '#c99460', floorB: '#bb8653', floorLine: '#8a5a34',
    wallTop: '#6e4c36', wallFace: '#efdfbf', wallPattern: '#e2cc9f', skirting: '#7e4f2c',
    wood: '#b07a4a', woodDark: '#7a4c2a', fabric: '#b2404f', fabricB: '#3f7cac',
    accent: '#e3b04b', accentB: '#5a9a6e', metal: '#bfc4c9', ink: '#3a2618', ao: '#3a2416',
  },
  kids: {
    floorA: '#c3bff0', floorB: '#b8b3ea', floorLine: '#a39ddd',
    wallTop: '#6c56a0', wallFace: '#ffe3a1', wallPattern: '#ffd277', skirting: '#ffffff',
    wood: '#f0be86', woodDark: '#c98b4e', fabric: '#6ec6ff', fabricB: '#ff8fb8',
    accent: '#ffd166', accentB: '#7bd88f', metal: '#d9dce6', ink: '#3b3060', ao: '#3b2f6b',
  },
  office: {
    floorA: '#5e402c', floorB: '#543826', floorLine: '#36231a',
    wallTop: '#2c3a38', wallFace: '#2f504c', wallPattern: '#2a4642', skirting: '#1c2a29',
    wood: '#8a5c3b', woodDark: '#5e3c24', fabric: '#3d5a80', fabricB: '#c25b4a',
    accent: '#f4a259', accentB: '#7ac29a', metal: '#9aa3ad', ink: '#1b1410', ao: '#120a06',
  },
  spin: {
    floorA: '#2f4a60', floorB: '#283f54', floorLine: '#1a2b3b',
    wallTop: '#22384a', wallFace: '#27475d', wallPattern: '#22404f', skirting: '#18303f',
    wood: '#6b5442', woodDark: '#4a372b', fabric: '#7f5a9a', fabricB: '#4fa3b8',
    accent: '#6be3ff', accentB: '#ff6b8b', metal: '#8ea3b5', ink: '#0d1622', ao: '#05090f',
  },
};

export const palette = (t: RoomTheme): ThemePalette => PALETTES[t] ?? PALETTES.laundry;

/** The hero sock and its pair. */
export interface SockLook {
  body: string;
  hi: string;
  dark: string;
  outline: string;
  heel: string;
  cuff: string;
  cuffShade: string;
  bear: string;
  bearLight: string;
}

export const SOCK_HERO: SockLook = {
  body: '#ff7db5', hi: '#ffc0dc', dark: '#e2529a', outline: '#8f2459', heel: '#f0589f',
  cuff: '#ffffff', cuffShade: '#eadde6', bear: '#94603d', bearLight: '#e3b384',
};

export const SOCK_PAIR: SockLook = {
  body: '#ff92a6', hi: '#ffc9d2', dark: '#e9677f', outline: '#94304a', heel: '#f5708a',
  cuff: '#fffaf4', cuffShade: '#eee1da', bear: '#9a6741', bearLight: '#e8bb8c',
};
