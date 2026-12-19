// DOCX export entry point (Phase 6). Loads the self-hosted JSZip
// vendor build lazily (local file only, CSP script-src 'self'),
// generates the .docx entirely on-device and runs the five-pass
// validation (rendering pass stays unverified in-browser).
import { generateDocx } from './docx.js';
import { validateDocx } from './validate.js';

let jszipPromise = null;
export function loadJSZip() {
  if (globalThis.JSZip) return Promise.resolve(globalThis.JSZip);
  if (!jszipPromise) {
    jszipPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('../../vendor/zip/jszip.min.js', import.meta.url).href;
      script.onload = () => (globalThis.JSZip
        ? resolve(globalThis.JSZip)
        : reject(new Error('JSZip vendor build did not initialise')));
      script.onerror = () => reject(new Error('JSZip vendor build failed to load'));
      document.head.appendChild(script);
    });
  }
  return jszipPromise;
}

/**
 * @param {object} structure vision-adx-ocr/structure@1 document
 * @param {object} options see planExport in ./docx.js
 * @returns {Promise<{blob, report, validation}>}
 */
export async function exportDocx(structure, options = {}) {
  const JSZip = options.JSZip || await loadJSZip();
  const { blob, parts, plan, report } = await generateDocx(structure,
    { ...options, JSZip });
  const validation = validateDocx(parts, plan);
  return { blob, report, validation };
}

export { generateDocx, buildDocxParts, planExport, planPage } from './docx.js';
export { validateDocx } from './validate.js';
