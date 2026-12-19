// Phase 1 application shell. No OCR engine, no complete UI (Phases 2-3).
import { APP_CONFIG } from './core/config.js';

const status = document.getElementById('status');
if (status) {
  status.textContent =
    `पुनर्बांधणी सुरू आहे — Phase ${APP_CONFIG.phase} foundation (v${APP_CONFIG.version}). ` +
    'हे प्रकाशनासाठी तयार app नाही.';
}
