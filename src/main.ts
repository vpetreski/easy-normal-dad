import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import './style.css';
import { App } from './app';

/** The saved language, else the browser's (es* = Spanish), for the DOM cards drawn before the app starts. */
function savedLang(): 'en' | 'es' {
  try {
    const saved = (JSON.parse(localStorage.getItem('end.settings.v1') ?? '{}') as { lang?: string }).lang;
    if (saved === 'en' || saved === 'es') return saved;
  } catch { /* default */ }
  return typeof navigator !== 'undefined' && navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en';
}

/** Fill the #loading and #rotate cards (data-en / data-es) in the saved language. */
function localizeCards(): void {
  const lang = savedLang();
  document.querySelectorAll<HTMLElement>('#loading[data-en], #rotate [data-en]').forEach((el) => {
    el.textContent = el.dataset[lang] ?? el.textContent;
  });
}

async function boot(): Promise<void> {
  localizeCards(); // before the font wait, so the loading line is in the player's language from the start
  const root = document.getElementById('app')!;
  // Fonts are drawn on canvas, so wait for them (bounded) before the first frame.
  await Promise.race([
    Promise.all([
      document.fonts.load('600 32px Fredoka'),
      document.fonts.load('700 32px Fredoka'),
      document.fonts.load('400 16px "JetBrains Mono"'),
      document.fonts.load('700 16px "JetBrains Mono"'),
    ]),
    new Promise((r) => setTimeout(r, 2500)),
  ]);
  // Portrait phones get the turn-your-phone card; the game scene pauses while body[data-portrait="1"].
  const portrait = matchMedia('(orientation: portrait) and (pointer: coarse)');
  const syncPortrait = () => {
    document.body.dataset.portrait = portrait.matches ? '1' : '0';
    localizeCards();
  };
  portrait.addEventListener('change', syncPortrait);
  syncPortrait();
  const app = new App(root);
  app.start();
  document.getElementById('loading')?.remove();
}

void boot();
