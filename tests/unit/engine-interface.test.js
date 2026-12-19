import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OcrEngine, assertHonestResult } from '../../src/ocr/engine-interface.js';

test('Phase 1 engine stub refuses instead of faking OCR', async () => {
  await assert.rejects(() => new OcrEngine().recognizePage(), /Phase 3/);
});
test('regression: empty OCR must not report 100% confidence', () => {
  assert.throws(() => assertHonestResult({ text: '', confidence: 100 }), /100%/);
  assert.throws(() => assertHonestResult({ text: '  ', confidence: 100 }), /100%/);
  assert.equal(assertHonestResult({ text: '', confidence: null }).confidence, null);
  assert.equal(assertHonestResult({ text: 'मराठी', confidence: 92 }).text, 'मराठी');
});
