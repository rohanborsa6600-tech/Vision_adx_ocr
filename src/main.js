// Phase 2 entry: premium UI + import/preview. OCR engine is Phase 3.
import { APP_CONFIG } from './core/config.js';
import { initViewer } from './ui/viewer.js';

const root = document.documentElement;
document.getElementById('theme-toggle')?.addEventListener('click', () => {
  const dark = root.dataset.theme === 'dark' ||
    (!root.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'light' : 'dark';
});
initViewer();
console.info(`${APP_CONFIG.name} v${APP_CONFIG.version} phase ${APP_CONFIG.phase} (local-only)`);
