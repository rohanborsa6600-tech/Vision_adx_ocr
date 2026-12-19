// Phase 7 audit regression tests (performance/security).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { thumbnailScale, pixelCapFactor } from '../../src/ui/viewer-state.js';
import { validateImport } from '../../src/ui/import-validation.js';
import { esc } from '../../src/docx/docx.js';

test('thumbnailScale: huge MediaBox cannot force a huge canvas', () => {
  assert.ok(100000 * thumbnailScale(100000) <= 120);
  assert.ok(thumbnailScale(1200) > 0 && thumbnailScale(1200) <= 1);
});
test('pixelCapFactor caps tall/huge images at the pixel budget', () => {
  const f = pixelCapFactor(3600, 100000, 12 * 1024 * 1024);
  assert.ok(3600 * f * 100000 * f <= 12 * 1024 * 1024 + 1);
  assert.equal(pixelCapFactor(100, 100, 12 * 1024 * 1024), 1);
  assert.equal(pixelCapFactor(0, 0, 10), 1);
});
test('import limits: oversized and empty rejected', () => {
  assert.equal(validateImport({ name: 'a.pdf', type: 'application/pdf',
    size: 101 * 1024 * 1024 }).error, 'too-large');
  assert.equal(validateImport({ name: 'a.pdf', type: 'application/pdf',
    size: 0 }).error, 'empty-file');
});
test('DOCX esc neutralises XML injection from OCR text/title', () => {
  assert.equal(esc('<w:t>&"x"</w:t>'),
    '&lt;w:t&gt;&amp;&quot;x&quot;&lt;/w:t&gt;');
  assert.equal(esc('a\u0000b'), 'ab');
});
