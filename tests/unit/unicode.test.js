import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateDevanagari, normalizeNFC, countDevanagari } from '../../src/core/unicode.js';

test('clean Marathi words validate (incl. conjuncts and candra)', () => {
  for (const w of ['मराठी', 'वाङ्मय', 'अॅप', 'क्षत्रिय', 'ज्ञानी', 'श्री']) {
    assert.equal(validateDevanagari(w).ok, true, w);
  }
});
test('detached matra is flagged, not silently fixed', () => {
  const r = validateDevanagari(' ि'); // space + i-matra
  assert.equal(r.ok, false);
  assert.equal(r.issues[0].kind, 'detached-combining-mark');
});
test('trailing virama and edge joiner are flagged', () => {
  assert.equal(validateDevanagari('क्').issues[0].kind, 'trailing-virama');
  assert.equal(validateDevanagari('\u200Dक').issues[0].kind, 'edge-joiner');
});
test('NFC normalization and counting', () => {
  assert.equal(normalizeNFC('e\u0301'), '\u00E9');
  assert.equal(countDevanagari('मराठी OCR'), 5);
});
