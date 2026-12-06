// STUB — the UI module (G4) owns the strings table (src/ui/strings.ts) in English and Spanish.
import type { Lang } from '../contracts';

const STRINGS: Record<string, Record<Lang, string>> = {
  'menu.easy': { en: 'Easy', es: 'Fácil' },
  'menu.normal': { en: 'Normal', es: 'Normal' },
  'menu.dad': { en: 'Dad', es: 'Papá' },
};

export function translate(lang: Lang, key: string, vars?: Record<string, string | number>): string {
  let s = STRINGS[key]?.[lang] ?? STRINGS[key]?.en ?? key;
  if (vars) for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, String(v));
  return s;
}
