// The translator. src/ui owns the main strings table (src/ui/strings.ts); other modules register their own
// keys with registerStrings() at import time (src/game registers gameplay text). Missing or empty -> English -> the key.
import type { Lang } from '../contracts';
import { STRINGS } from './strings';

export type StringTable = Record<string, Record<Lang, string>>;

const TABLE: StringTable = { ...STRINGS };

export function registerStrings(t: StringTable): void {
  Object.assign(TABLE, t);
}

export function hasString(key: string): boolean {
  return key in TABLE;
}

export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  let s = TABLE[key]?.[lang] || TABLE[key]?.en || key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
