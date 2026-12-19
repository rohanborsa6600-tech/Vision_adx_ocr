// Production build allowlist. The build copies ONLY these inputs to dist/.
// Obsolete legacy files kept on main (by owner decision, 2026-12-19) live
// under tests/ and must never enter the production build or be referenced
// by the new application.
export const BUILD_INPUTS = Object.freeze(['index.html', 'src', 'vendor']);

// Legacy paths retained on main for history; excluded from production.
export const OBSOLETE_PATHS = Object.freeze([
  'tests/browser_phase3.py',
  'tests/browser_stabilization.py',
  'tests/browser_wait.py',
  'tests/compare_engines.py',
  'tests/corpus/R',
  'tests/holdout_stabilization.py',
  'tests/measure.js',
  'tests/ocr.html',
  'tests/phase2.html',
  'tests/phase2.js',
  'tests/profile_browser.py',
  'tests/profile_native.py',
  'tests/render_docx.py',
  'tests/shree_visual.py',
  'tests/test-runner.html',
]);

export function isObsoletePath(p) {
  return OBSOLETE_PATHS.includes(p) || p.startsWith('tests/');
}
