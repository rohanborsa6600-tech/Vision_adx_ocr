// Phase 3 entry: premium UI + import/preview + fully local OCR.
import { APP_CONFIG } from './core/config.js';
import { initViewer } from './ui/viewer.js';
import { initOcrPanel } from './ui/ocr-panel.js';

const root = document.documentElement;
document.getElementById('theme-toggle')?.addEventListener('click', () => {
  const dark = root.dataset.theme === 'dark' ||
    (!root.dataset.theme && matchMedia('(prefers-color-scheme: dark)').matches);
  root.dataset.theme = dark ? 'light' : 'dark';
});
let panel = null;
const viewer = initViewer({
  onDocumentChange: (state) => panel && panel.documentChanged(state),
  onPageChange: (page) => panel && panel.pageChanged(page),
});
panel = initOcrPanel({ viewer });
// Diagnostics hook for headless smoke tests (no document content leaves).
globalThis.__visionAdxOcr = { viewer, panel };
console.info(`${APP_CONFIG.name} v${APP_CONFIG.version} phase ${APP_CONFIG.phase} (local-only)`);
