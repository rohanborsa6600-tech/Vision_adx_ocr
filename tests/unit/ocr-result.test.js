import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeOcrResult, readingOrder } from '../../src/ocr/result.js';
import { cerWer, aggregateMetrics, normalizeForMetric } from '../../src/ocr/metrics.js';
import { validateLanguages } from '../../src/ocr/engine.js';
import { validateDevanagari } from '../../src/core/unicode.js';

test('empty OCR: confidence is null, never 100', () => {
  const r = normalizeOcrResult({ text: '', confidence: 100, words: [] }, { blank: true });
  assert.equal(r.text, '');
  assert.equal(r.confidence, null);
  assert.equal(r.blank, true);
  const r2 = normalizeOcrResult({ text: '   \n', confidence: 87, words: [] });
  assert.equal(r2.confidence, null);
});

test('bbox-less text is kept verbatim', () => {
  const r = normalizeOcrResult({ text: 'वाङ्मय अॅप\nदुसरी ओळ', confidence: 80 });
  assert.equal(r.text, 'वाङ्मय अॅप\nदुसरी ओळ');
  assert.equal(r.lines.length, 2);
  assert.equal(r.lines[0].bbox, null);
  assert.equal(r.confidence, 80);
});

test('words drive confidence + low-confidence list; boxes preserved', () => {
  const r = normalizeOcrResult({
    text: 'मराठी OCR मजकूर',
    confidence: 99,
    words: [
      { text: 'मराठी', confidence: 95, bbox: { x0: 0, y0: 0, x1: 50, y1: 20 } },
      { text: 'OCR', confidence: 40, bbox: { x0: 60, y0: 0, x1: 90, y1: 20 } },
      { text: 'मजकूर', confidence: 85 },
    ],
    lines: [{ text: 'मराठी OCR मजकूर', confidence: 73, bbox: { x0: 0, y0: 0, x1: 160, y1: 20 } }],
  });
  assert.ok(Math.abs(r.confidence - (95 + 40 + 85) / 3) < 0.01);
  assert.deepEqual(r.lowConfidenceWords.map((w) => w.text), ['OCR']);
  assert.equal(r.words[2].bbox, null);
});

test('reading order: row bands top-to-bottom, left-to-right inside', () => {
  const lines = [
    { text: 'उजवा', bbox: { x0: 300, y0: 102, x1: 380, y1: 130 } },
    { text: 'खालची ओळ', bbox: { x0: 10, y0: 200, x1: 200, y1: 228 } },
    { text: 'डावा', bbox: { x0: 10, y0: 100, x1: 90, y1: 128 } },
    { text: 'चौकट नाही', bbox: null },
  ];
  assert.deepEqual(readingOrder(lines).map((l) => l.text),
    ['डावा', 'उजवा', 'खालची ओळ', 'चौकट नाही']);
});

test('regression targets वाङ्मय / अॅप: valid Unicode, exact metric zero', () => {
  for (const w of ['वाङ्मय', 'अॅप']) {
    assert.equal(validateDevanagari(w).ok, true, w);
    const m = cerWer(w, w);
    assert.equal(m.cer, 0);
    assert.equal(m.wer, 0);
  }
  // Known engine errors are measured, not hidden.
  assert.ok(cerWer('वाङ्मय', 'वाद्य').cer > 0);
  assert.ok(cerWer('अॅप', 'अ/प').cer > 0);
});

test('CER/WER baseline normalization: NFC + whitespace collapse', () => {
  assert.equal(normalizeForMetric('  मराठी\n\n  मजकूर '), 'मराठी मजकूर');
  const m = cerWer('मराठी मजकूर', 'मराठी\nमजकूर');
  assert.equal(m.cer, 0);
  assert.equal(m.wer, 0);
  const blank = cerWer('', 'काहीतरी');
  assert.equal(blank.cer, null, 'blank reference CER undefined');
  assert.equal(blank.charEdits, [...'काहीतरी'].length);
  const agg = aggregateMetrics([cerWer('अब', 'अब'), cerWer('कड', 'क')]);
  assert.equal(agg.refChars, 4);
  assert.equal(agg.cer, 0.25);
});

test('languages: mar/hin/eng ok, Sanskrit honestly unavailable, no CDN', () => {
  assert.deepEqual(validateLanguages(['mar', 'eng', 'mar']), ['mar', 'eng']);
  assert.deepEqual(validateLanguages(['hin']), ['hin']);
  assert.throws(() => validateLanguages(['san']), /san\.traineddata\.gz/);
  assert.throws(() => validateLanguages(['mar', 'san']), /उपलब्ध नाही/);
  assert.throws(() => validateLanguages([]), /किमान एक/);
  assert.throws(() => validateLanguages(['xyz']), /अज्ञात/);
});
