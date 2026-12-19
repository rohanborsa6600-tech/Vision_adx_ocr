// Phase 4 candidate-pass merge rules: evidence-based replacement
// only, transparent records, clean pages skip candidate passes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  wordPenalty, scoreWord, isSuspectWord, isGarbageWord,
  pageNeedsCandidates, mergeCandidates, rebuildText,
} from '../../src/ocr/candidates.js';
import { upscaleGray } from '../../src/ocr/preprocess.js';

const box = (x0) => ({ x0, y0: 0, x1: x0 + 50, y1: 30 });

test('validity penalties: detached marks, trailing virama, joiners, mixed script', () => {
  assert.equal(wordPenalty('वाङ्मय'), 0);
  assert.equal(wordPenalty('ऋतू'), 0);
  assert.ok(wordPenalty('\u093Eक') >= 25); // detached matra
  assert.ok(wordPenalty('क्') >= 25); // trailing virama
  assert.ok(wordPenalty('र्\u200Dहस्व') >= 8); // ZWJ
  assert.ok(wordPenalty('अ/प') >= 15);
  assert.ok(wordPenalty('मराठीABC') >= 20);
  assert.ok(scoreWord({ text: 'ऋतू', confidence: 92 })
    > scoreWord({ text: 'त्रश्\u200Dतू', confidence: 25 }));
});

test('suspect + garbage detection drives selective passes', () => {
  assert.equal(isSuspectWord({ text: 'वाद्य', confidence: 48 }), true);
  assert.equal(isSuspectWord({ text: 'मराठी', confidence: 97 }), false);
  assert.equal(isGarbageWord({ text: '(017655', confidence: 0 }), true);
  assert.equal(isGarbageWord({ text: 'अ/प,', confidence: 51 }), false);
  assert.equal(isGarbageWord({ text: 'मराठी', confidence: 97 }), false);
  // Clean page: no candidate passes at all.
  assert.equal(pageNeedsCandidates([
    { text: 'गावाच्या', confidence: 96 }, { text: 'नदीचे', confidence: 95 },
  ]), false);
  assert.equal(pageNeedsCandidates([
    { text: 'गावाच्या', confidence: 96 }, { text: 'वाद्य', confidence: 48 },
  ]), true);
});

test('merge: suspect word replaced only on clear score evidence', () => {
  const base = [
    { text: 'कर्तृत्व', confidence: 93, bbox: box(0) },
    { text: 'त्रश्\u200Dतू', confidence: 25, bbox: box(60) },
    { text: 'ळकार', confidence: 89, bbox: box(120) },
  ];
  const candidate = [{
    name: 'mar+hin',
    words: [
      { text: 'कर्तृत्व', confidence: 90, bbox: box(0) },
      { text: 'ऋतू', confidence: 92, bbox: box(60) },
      { text: 'व्ठकार', confidence: 91, bbox: box(120) },
    ],
  }];
  const { words, replacements } = mergeCandidates(base, candidate, { margin: 5 });
  assert.equal(words[1].text, 'ऋतू');
  // ळकार (89, clean) is suspect by confidence but candidate score
  // 91 does not clear margin 5, so the primary word stands.
  assert.equal(words[2].text, 'ळकार');
  assert.equal(replacements.length, 1);
  assert.deepEqual(replacements[0], {
    from: 'त्रश्\u200Dतू', to: 'ऋतू', source: 'mar+hin',
    fromConfidence: 25, toConfidence: 92,
  });
});

test('merge: confident clean words are never replaced', () => {
  const base = [{ text: 'एवात्र', confidence: 96, bbox: box(0) }];
  const candidate = [{
    name: 'mar+hin',
    words: [{ text: 'एवाच', confidence: 99, bbox: box(0) }],
  }];
  const { words, replacements } = mergeCandidates(base, candidate, { margin: 5 });
  assert.equal(words[0].text, 'एवात्र');
  assert.equal(replacements.length, 0);
});

test('merge: scaled candidate bboxes align (upscale2 table pass)', () => {
  const base = [{ text: 'त', confidence: 41, bbox: box(100) }];
  const candidate = [{
    name: 'upscale2', scale: 0.5,
    words: [{ text: '७', confidence: 93, bbox: { x0: 200, y0: 0, x1: 300, y1: 60 } }],
  }];
  const { words } = mergeCandidates(base, candidate, { margin: 5 });
  assert.equal(words[0].text, '७');
  assert.deepEqual(words[0].bbox, box(100)); // base geometry kept
});

test('rebuildText preserves layout by token substitution', () => {
  const base = [
    { text: 'वस्तू', confidence: 60 }, { text: 'द्र', confidence: 74 },
    { text: 'त', confidence: 41 },
  ];
  const merged = [
    { text: 'वस्तू', confidence: 60 }, { text: 'दर', confidence: 90 },
    { text: '७', confidence: 93 },
  ];
  assert.equal(rebuildText('वस्तू   द्र\nत', base, merged), 'वस्तू   दर\n७');
  // Misaligned token stream falls back to joined merged words.
  assert.equal(rebuildText('एक दोन तीन चार', base, merged), 'वस्तू दर ७');
});

test('upscaleGray doubles dimensions and preserves ink', () => {
  const gray = new Uint8ClampedArray([0, 255, 255, 255]);
  const up = upscaleGray(gray, 2, 2, 2);
  assert.equal(up.width, 4);
  assert.equal(up.height, 4);
  assert.equal(up.gray[0], 0);
  assert.equal(up.gray[15], 255);
});

test('Phase 7: candidate appending only trailing punctuation is rejected', async () => {
  const { mergeCandidates } = await import('../../src/ocr/candidates.js');
  const base = [{ text: 'पयः', confidence: 68, bbox: { x0: 0, y0: 0, x1: 100, y1: 40 } }];
  const cand = [{ name: 'san', words: [{ text: 'पयः॥', confidence: 87, bbox: { x0: 0, y0: 0, x1: 110, y1: 40 } }] }];
  const { words, replacements } = mergeCandidates(base, cand);
  assert.equal(words[0].text, 'पयः');
  assert.equal(replacements.length, 0);
});
