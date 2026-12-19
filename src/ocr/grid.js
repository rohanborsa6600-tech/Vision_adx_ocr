// Barakhadi / glyph-grid handling (Phase 3, benchmark-driven).
// Plain Tesseract merges isolated akshara cells into one long word
// (corpus letters pages: CER 32-40%, WER ~100%). Expanding the white
// gutters between cells and OCR-ing as a uniform block (PSM 6) measured
// CER 9.8/5.3/~7% on the same pages. Detection is conservative so normal
// prose (wide word columns) is never rewritten as a grid.
import { otsuThreshold } from './preprocess.js';

function bands(projection, minGap, minSize) {
  const out = [];
  let start = -1;
  let gap = 0;
  for (let i = 0; i < projection.length; i++) {
    if (projection[i] > 0) {
      if (start < 0) start = i;
      gap = 0;
    } else if (start >= 0) {
      gap++;
      if (gap >= minGap) { out.push([start, i - gap + 1]); start = -1; gap = 0; }
    }
  }
  if (start >= 0) out.push([start, projection.length]);
  return out.filter(([a, b]) => b - a >= minSize);
}

function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * Analyze row/column structure. A grid page has several row bands, each
 * split into many narrow cell columns (cell width comparable to row
 * height, unlike prose words which are much wider than tall).
 */
export function analyzeGrid(gray, width, height) {
  const threshold = otsuThreshold(gray) ?? 180;
  const rowProjection = new Uint32Array(height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (gray[y * width + x] <= threshold) rowProjection[y]++;
    }
  }
  const rows = bands(rowProjection, 10, 8).map(([y0, y1]) => {
    const colProjection = new Uint32Array(width);
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < width; x++) {
        if (gray[y * width + x] <= threshold) colProjection[x]++;
      }
    }
    return { y0, y1, cols: bands(colProjection, 6, 3) };
  });
  const colsPerRow = rows.map((r) => r.cols.length);
  const cellWidths = rows.flatMap((r) => r.cols.map(([a, b]) => b - a));
  const rowHeights = rows.map((r) => r.y1 - r.y0);
  const medianCols = median(colsPerRow);
  const medianCellWidth = median(cellWidths);
  const medianRowHeight = median(rowHeights);
  const gridRows = rows.filter((r) => r.cols.length >= 8).length;
  const isGrid = rows.length >= 3
    && medianCols >= 8
    && gridRows >= Math.ceil(rows.length * 0.6)
    && medianRowHeight > 0
    && medianCellWidth <= medianRowHeight;
  return {
    isGrid, rows, medianCols, medianCellWidth, medianRowHeight, threshold,
  };
}

/**
 * Rebuild the page with widened gutters between cells and rows.
 * Gap scales with row height (measured optimum ~2.2x row height with
 * PSM 6; larger gaps plateau, PSM 3 collapses on expanded pages).
 * Returns {gray, width, height, analysis} or null when not a grid.
 */
export function expandGrid(gray, width, height, analysis = analyzeGrid(gray, width, height)) {
  if (!analysis.isGrid) return null;
  const gap = Math.max(24, Math.round(analysis.medianRowHeight * 2.2));
  const rowGap = Math.max(20, Math.round(analysis.medianRowHeight * 0.8));
  const newWidth = Math.max(...analysis.rows.map(
    (r) => r.cols.reduce((s, [a, b]) => s + (b - a), 0) + gap * (r.cols.length + 1),
  ));
  const newHeight = analysis.rows.reduce((s, r) => s + (r.y1 - r.y0), 0)
    + rowGap * (analysis.rows.length + 1);
  const out = new Uint8ClampedArray(newWidth * newHeight).fill(255);
  let oy = rowGap;
  for (const row of analysis.rows) {
    let ox = gap;
    for (const [a, b] of row.cols) {
      for (let y = row.y0; y < row.y1; y++) {
        for (let x = a; x < b; x++) {
          out[(oy + y - row.y0) * newWidth + ox + x - a] = gray[y * width + x];
        }
      }
      ox += (b - a) + gap;
    }
    oy += (row.y1 - row.y0) + rowGap;
  }
  return { gray: out, width: newWidth, height: newHeight, analysis, gap, rowGap };
}

/**
 * Layout-based PSM for auto mode (measured): single-line/isolated pages
 * and table-like pages (few wide columns per row) read far better as a
 * uniform block (PSM 6) — market table 31 -> 4 char edits, isolated
 * velanti empty -> correct. Normal prose stays PSM 3 (automatic).
 * Returns '6' or null (no layout opinion).
 */
export function layoutPsm(analysis) {
  if (!analysis || !analysis.rows.length) return null;
  if (analysis.rows.length <= 1) return '6';
  if (analysis.rows.length >= 3 && analysis.medianCols <= 4) return '6';
  return null;
}
