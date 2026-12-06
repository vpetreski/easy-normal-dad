import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/600.css';
import '@fontsource/fredoka/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import './style.css';
import { App } from './app';

async function boot(): Promise<void> {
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
    let lang = 'en';
    try {
      lang = (JSON.parse(localStorage.getItem('end.settings.v1') ?? '{}') as { lang?: string }).lang
        ?? (navigator.language.toLowerCase().startsWith('es') ? 'es' : 'en');
    } catch { /* default */ }
    document.querySelectorAll<HTMLElement>('#rotate [data-en]').forEach((el) => {
      el.textContent = el.dataset[lang === 'es' ? 'es' : 'en'] ?? el.textContent;
    });
  };
  portrait.addEventListener('change', syncPortrait);
  syncPortrait();
  const app = new App(root);
  app.start();
  document.getElementById('loading')?.remove();
}

void boot();
