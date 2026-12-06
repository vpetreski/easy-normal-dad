import type { Difficulty, Progress, Settings } from '../contracts';

const SETTINGS_KEY = 'end.settings.v1';
const PROGRESS_KEY = 'end.progress.v1';

export const defaultSettings = (): Settings => ({
  lang: typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('es') ? 'es' : 'en',
  master: 0.9,
  music: 0.7,
  sfx: 0.9,
  reducedMotion:
    typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  highContrast: false,
  lastDifficulty: 'normal',
});

const zero = <T>(v: T): Record<Difficulty, T> => ({ easy: v, normal: v, dad: v });

export const defaultProgress = (): Progress => ({
  best: zero<number | null>(null),
  unlocked: zero(0),
  achievements: [],
  dadWins: 0,
  runs: 0,
});

function read<T extends object>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(value));
  } catch {
    /* private mode or full storage: the game still runs */
  }
}

export const loadSettings = (): Settings => read(SETTINGS_KEY, defaultSettings());
export const saveSettings = (s: Settings): void => write(SETTINGS_KEY, s);
export const loadProgress = (): Progress => {
  const p = read(PROGRESS_KEY, defaultProgress());
  const d = defaultProgress();
  return { ...p, best: { ...d.best, ...p.best }, unlocked: { ...d.unlocked, ...p.unlocked } };
};
export const saveProgress = (p: Progress): void => write(PROGRESS_KEY, p);
