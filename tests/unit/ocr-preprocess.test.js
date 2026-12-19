import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeGray, otsuThreshold, binarize, adaptiveThreshold, contrastStretch,
  denoiseIsolated, estimateSkew, rotateGray, preprocessGray, choosePsm,
  toGrayscale,
} from '../../src/ocr/preprocess.js';

function blankPage(w = 200, h = 280, v = 255) {
  return new Uint8ClampedArray(w * h).fill(v);
}
function drawBars(gray, w, { value = 0, rows = 8, x0 = 20, x1 = 180 } = {}) {
  for (let r = 0; r < rows; r++) {
    const y0 = 30 + r * 28;
    for (let y = y0; y < y0 + 8; y++) {
      for (let x = x0; x < x1; x++) {
        if (x % 24 < 16) gray[y * w + x] = value; // word-like segments
      }
    }
  }
  return gray;
}

test('blank detection: pure white is blank, faint text is NOT blank', () => {
  assert.equal(analyzeGray(blankPage(), 200, 280).blank, true);
  const faint = drawBars(blankPage(), 200, { value: 175 });
  const stats = analyzeGray(faint, 200, 280);
  assert.equal(stats.blank, false, 'faint strokes must never be skipped');
  assert.ok(stats.inkRatio > 0.001);
  // Uneven/textured empty scan: contrast present -> not called blank.
  const textured = blankPage();
  for (let i = 0; i < textured.length; i++) textured[i] = 230 + (i % 25);
  assert.equal(analyzeGray(textured, 200, 280).blank, false);
});

test('Otsu: bimodal threshold separates ink/paper; single intensity -> null', () => {
  const page = drawBars(blankPage(), 200, { value: 40 });
  const t = otsuThreshold(page);
  assert.ok(t >= 40 && t < 255, `threshold ${t}`);
  const bin = binarize(page, t);
  assert.equal(bin[30 * 200 + 25], 0);
  assert.equal(bin[0], 255);
  assert.equal(otsuThreshold(blankPage(50, 50, 200)), null);
});

test('adaptive threshold handles uneven lighting', () => {
  const w = 200; const h = 120;
  const page = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) page[y * w + x] = x < w / 2 ? 150 : 245;
  }
  drawBars(page, w, { value: 60, rows: 3 });
  const out = adaptiveThreshold(page, w, h, 41, 15);
  assert.equal(out[32 * w + 25], 0, 'ink on dark side kept');
  assert.equal(out[32 * w + 170], 0, 'ink on light side kept');
  assert.equal(out[5 * w + 25], 255, 'dark background becomes paper');
  assert.equal(out[5 * w + 170], 255);
});

test('contrast stretch darkens faint ink, keeps paper white', () => {
  const page = drawBars(blankPage(), 200, { value: 190 });
  const out = contrastStretch(page);
  assert.ok(out[30 * 200 + 25] < 120);
  assert.equal(out[0], 255);
});

test('denoise removes isolated specks but preserves 1px matra strokes', () => {
  const w = 120; const h = 80;
  const page = blankPage(w, h);
  // Thin horizontal shirorekha/matra-like stroke + vertical stem.
  for (let x = 20; x < 90; x++) page[30 * w + x] = 0;
  for (let y = 30; y < 60; y++) page[y * w + 50] = 0;
  page[5 * w + 5] = 0; // isolated speck
  const out = denoiseIsolated(page, w, h);
  assert.equal(out[5 * w + 5], 255, 'speck removed');
  for (let x = 20; x < 90; x++) assert.equal(out[30 * w + x], 0, `stroke x=${x}`);
  for (let y = 30; y < 60; y++) assert.equal(out[y * w + 50], 0, `stem y=${y}`);
});

test('deskew: projection profile recovers synthetic skew', () => {
  const w = 400; const h = 520;
  const page = drawBars(blankPage(w, h), w, { rows: 14, x0: 40, x1: 360 });
  assert.ok(Math.abs(estimateSkew(page, w, h)) <= 0.3, 'upright page ~0');
  const skewed = rotateGray(page, w, h, 3);
  const est = estimateSkew(skewed, w, h);
  assert.ok(Math.abs(est - 3) <= 0.6, `estimated ${est}, expected ~3`);
  const fixed = preprocessGray(skewed, w, h, 'deskew-contrast');
  assert.ok(Math.abs(fixed.skewDeg - 3) <= 0.6);
  assert.equal(fixed.mode, 'deskew-contrast');
});

test('preprocess auto: clean page raw, faint contrast, blank untouched', () => {
  const clean = drawBars(blankPage(), 200, { value: 0 });
  assert.equal(preprocessGray(clean, 200, 280, 'auto').mode, 'raw');
  const faint = drawBars(blankPage(), 200, { value: 185 });
  const faintOut = preprocessGray(faint, 200, 280, 'auto');
  assert.ok(['contrast', 'deskew-contrast'].includes(faintOut.mode));
  const blank = preprocessGray(blankPage(), 200, 280, 'auto');
  assert.equal(blank.stats.blank, true);
  assert.throws(() => preprocessGray(clean, 200, 280, 'magic'), /Unknown/);
});

test('PSM choice: sparse page -> 6 (measured; 11 returns empty), normal -> 3', () => {
  const sparse = blankPage(400, 520);
  for (let x = 180; x < 220; x++) for (let y = 250; y < 262; y++) sparse[y * 400 + x] = 0;
  assert.equal(choosePsm(analyzeGray(sparse, 400, 520)), '6');
  const normal = drawBars(blankPage(), 200, { value: 0 });
  assert.equal(choosePsm(analyzeGray(normal, 200, 280)), '3');
  assert.equal(choosePsm(analyzeGray(normal, 200, 280), '6'), '6');
});

test('grayscale composites transparency over white', () => {
  const rgba = new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255]);
  const gray = toGrayscale(rgba, 2, 1);
  assert.equal(gray[0], 255);
  assert.equal(gray[1], 0);
});

import { analyzeGrid, expandGrid } from '../../src/ocr/grid.js';

test('grid detection: barakhadi-like cells yes, prose words no', () => {
  const w = 900; const h = 500;
  const grid = new Uint8ClampedArray(w * h).fill(255);
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 12; c++) {
      const x0 = 40 + c * 70; const y0 = 40 + r * 90;
      for (let y = y0; y < y0 + 45; y++) {
        for (let x = x0; x < x0 + 32; x++) grid[y * w + x] = 0;
      }
    }
  }
  const a = analyzeGrid(grid, w, h);
  assert.equal(a.isGrid, true);
  assert.equal(a.medianCols, 12);
  const expanded = expandGrid(grid, w, h, a);
  assert.ok(expanded.width > w, 'gutters widened');
  assert.ok(expanded.gap >= 80);

  const prose = new Uint8ClampedArray(w * h).fill(255);
  for (let r = 0; r < 5; r++) {
    for (let c = 0; c < 6; c++) {
      const x0 = 40 + c * 145; const y0 = 40 + r * 90;
      for (let y = y0; y < y0 + 40; y++) {
        for (let x = x0; x < x0 + 115; x++) prose[y * w + x] = 0;
      }
    }
  }
  assert.equal(analyzeGrid(prose, w, h).isGrid, false);
  assert.equal(expandGrid(prose, w, h), null);
});
