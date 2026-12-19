// Image preprocessing for local OCR (Phase 3). Pure functions over
// grayscale buffers (Uint8ClampedArray, 0=black, 255=white) so they are
// unit-testable without a canvas. Design rules:
// - Never destroy thin strokes: denoise removes only isolated pixels,
//   no blur/morphology that could eat matras (velanti, reph, anusvara).
// - Blank detection is conservative: a page is "blank" only when there is
//   essentially no ink AND no contrast, so faint text is never skipped.
// - Every transform is chosen by benchmark evidence (BENCHMARKS.md),
//   not by assumption; "auto" applies the measured policy.

export const PREPROCESS_MODES = Object.freeze([
  'auto', 'raw', 'contrast', 'otsu', 'adaptive', 'deskew', 'deskew-otsu', 'deskew-contrast',
]);

/** RGBA ImageData-like {data,width,height} -> grayscale buffer. */
export function toGrayscale(rgba, width, height) {
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, j = 0; i < out.length; i++, j += 4) {
    const a = rgba[j + 3] / 255;
    // Composite over white so transparent pixels read as paper, not ink.
    const r = rgba[j] * a + 255 * (1 - a);
    const g = rgba[j + 1] * a + 255 * (1 - a);
    const b = rgba[j + 2] * a + 255 * (1 - a);
    out[i] = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
  }
  return out;
}

export function histogram(gray) {
  const hist = new Uint32Array(256);
  for (const v of gray) hist[v]++;
  return hist;
}

function percentile(hist, total, p) {
  const target = total * p;
  let acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= target) return v;
  }
  return 255;
}

/**
 * Page statistics used for blank detection, auto mode and PSM choice.
 * ink = pixels clearly darker than paper (gray < 180).
 */
export function analyzeGray(gray, width, height) {
  const hist = histogram(gray);
  const total = Math.max(1, gray.length);
  let sum = 0;
  let ink = 0;
  let inkSum = 0;
  let dark = 0;
  for (let v = 0; v < 256; v++) {
    sum += v * hist[v];
    if (v < 180) { ink += hist[v]; inkSum += v * hist[v]; }
    if (v < 100) dark += hist[v];
  }
  const p1 = percentile(hist, total, 0.01);
  const p5 = percentile(hist, total, 0.05);
  const p50 = percentile(hist, total, 0.5);
  const p95 = percentile(hist, total, 0.95);
  const inkRatio = ink / total;
  // Conservative blank: almost no ink and almost no contrast. Faint text
  // (light gray strokes) still has inkRatio well above this floor, and a
  // textured/uneven blank scan has contrast, so neither is called blank.
  const blank = inkRatio < 0.00005 && p95 - p5 < 12;
  return {
    width, height, mean: sum / total, inkRatio, darkRatio: dark / total,
    // Mean darkness of ink pixels: clean print ~30, blur ~110, faint ~170
    // (measured on corpus). Drives the auto contrast decision.
    inkMean: ink ? inkSum / ink : 255,
    p1, p5, p50, p95, contrast: p95 - p1, blank,
  };
}

/** Otsu threshold. Returns null for a (near) single-intensity image. */
export function otsuThreshold(gray) {
  const hist = histogram(gray);
  const total = gray.length;
  let sum = 0;
  for (let v = 0; v < 256; v++) sum += v * hist[v];
  let sumB = 0;
  let wB = 0;
  let best = -1;
  let threshold = null;
  for (let v = 0; v < 256; v++) {
    wB += hist[v];
    if (wB === 0) continue;
    const wF = total - wB;
    if (wF === 0) break;
    sumB += v * hist[v];
    const mB = sumB / wB;
    const mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) * (mB - mF);
    if (between > best) { best = between; threshold = v; }
  }
  // Single-intensity (or effectively so): no meaningful split.
  if (threshold === null || best <= 0) return null;
  return threshold;
}

export function binarize(gray, threshold) {
  const out = new Uint8ClampedArray(gray.length);
  for (let i = 0; i < gray.length; i++) out[i] = gray[i] <= threshold ? 0 : 255;
  return out;
}

/**
 * Adaptive (local mean) threshold via integral image. Helps uneven
 * lighting / show-through where a global threshold fails. Window is
 * large relative to stroke width so matras are not hollowed out.
 */
export function adaptiveThreshold(gray, width, height, window = 51, offset = 18) {
  const integral = new Float64Array((width + 1) * (height + 1));
  for (let y = 0; y < height; y++) {
    let rowSum = 0;
    for (let x = 0; x < width; x++) {
      rowSum += gray[y * width + x];
      integral[(y + 1) * (width + 1) + x + 1] =
        integral[y * (width + 1) + x + 1] + rowSum;
    }
  }
  const half = Math.floor(window / 2);
  const out = new Uint8ClampedArray(gray.length);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - half);
    const y1 = Math.min(height, y + half + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - half);
      const x1 = Math.min(width, x + half + 1);
      const area = (x1 - x0) * (y1 - y0);
      const s = integral[y1 * (width + 1) + x1] - integral[y0 * (width + 1) + x1]
        - integral[y1 * (width + 1) + x0] + integral[y0 * (width + 1) + x0];
      const mean = s / area;
      out[y * width + x] = gray[y * width + x] < mean - offset ? 0 : 255;
    }
  }
  return out;
}

/** Percentile contrast stretch (1%..99.5% clipped), paper stays white. */
export function contrastStretch(gray) {
  const hist = histogram(gray);
  const lo = percentile(hist, gray.length, 0.01);
  const hi = percentile(hist, gray.length, 0.995);
  if (hi - lo < 16) return Uint8ClampedArray.from(gray);
  const out = new Uint8ClampedArray(gray.length);
  const scale = 255 / (hi - lo);
  for (let i = 0; i < gray.length; i++) {
    out[i] = Math.max(0, Math.min(255, (gray[i] - lo) * scale));
  }
  return out;
}

/**
 * Remove isolated ink specks and isolated paper holes only. A pixel is
 * changed only when none of its 8 neighbours agree with it, so connected
 * strokes — including 1px matra strokes — are preserved exactly.
 */
export function denoiseIsolated(gray, width, height, inkBelow = 180) {
  const out = Uint8ClampedArray.from(gray);
  const isInk = (x, y) => gray[y * width + x] < inkBelow;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const ink = isInk(x, y);
      let same = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if ((dx || dy) && isInk(x + dx, y + dy) === ink) same++;
        }
      }
      if (same === 0) out[y * width + x] = ink ? 255 : 0;
    }
  }
  return out;
}

/**
 * Skew angle (degrees, positive = text slopes down to the right) by
 * projection-profile variance search on a downsampled ink mask.
 * Searches -6..+6 degrees; returns 0 when there is too little ink.
 */
export function estimateSkew(gray, width, height, maxAngle = 6) {
  // Collect ink points, subsampled to bound cost on large pages.
  const points = [];
  // Hash-subsample ink pixels: a regular lattice aliases the projection
  // score at 0 degrees and hides real skew (measured on corpus skew.png).
  const keepMod = Math.max(1, Math.floor((width * height) / 400000));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (gray[y * width + x] < 180
        && ((x * 31 + y * 17) % keepMod === 0)) points.push([x, y]);
    }
  }
  if (points.length < 200) return 0;
  const cx = width / 2;
  const cy = height / 2;
  const score = (deg) => {
    const rad = (deg * Math.PI) / 180;
    const sin = Math.sin(rad);
    const cos = Math.cos(rad);
    const bins = new Map();
    for (const [x, y] of points) {
      // Row coordinate after rotating by -deg.
      const row = Math.round((-(x - cx) * sin + (y - cy) * cos) / 2);
      bins.set(row, (bins.get(row) || 0) + 1);
    }
    let s = 0;
    for (const n of bins.values()) s += n * n;
    return s;
  };
  let bestAngle = 0;
  let bestScore = score(0);
  for (let a = -maxAngle; a <= maxAngle; a += 0.5) {
    const s = score(a);
    if (s > bestScore) { bestScore = s; bestAngle = a; }
  }
  // Refine around the coarse winner.
  for (let a = bestAngle - 0.4; a <= bestAngle + 0.4; a += 0.1) {
    const s = score(a);
    if (s > bestScore) { bestScore = s; bestAngle = a; }
  }
  return Math.round(bestAngle * 10) / 10;
}

/** Rotate grayscale by `deg` (positive = clockwise) with bilinear sampling. */
export function rotateGray(gray, width, height, deg) {
  if (!deg) return Uint8ClampedArray.from(gray);
  const rad = (deg * Math.PI) / 180;
  const sin = Math.sin(rad);
  const cos = Math.cos(rad);
  const cx = width / 2;
  const cy = height / 2;
  const out = new Uint8ClampedArray(width * height).fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      // Inverse-map output pixel to source.
      const dx = x - cx;
      const dy = y - cy;
      const sx = cx + dx * cos + dy * sin;
      const sy = cy - dx * sin + dy * cos;
      const x0 = Math.floor(sx);
      const y0 = Math.floor(sy);
      if (x0 < 0 || y0 < 0 || x0 >= width - 1 || y0 >= height - 1) continue;
      const fx = sx - x0;
      const fy = sy - y0;
      const i = y0 * width + x0;
      out[y * width + x] = Math.round(
        gray[i] * (1 - fx) * (1 - fy) + gray[i + 1] * fx * (1 - fy)
        + gray[i + width] * (1 - fx) * fy + gray[i + width + 1] * fx * fy,
      );
    }
  }
  return out;
}

/**
 * Auto policy (benchmark-tuned, see BENCHMARKS.md Phase 3): deskew only
 * when skew is real, contrast-stretch only faint pages, otherwise leave
 * the page raw — Tesseract's internal Otsu handles clean print and
 * external binarization measured worse on this corpus.
 */
export function chooseAutoMode(stats, skewDeg) {
  if (stats.blank) return 'raw';
  if (Math.abs(skewDeg) >= 0.7) {
    // Geometry only unless ink is also faint: rotation + contrast
    // measured worse than rotation alone on the skewed corpus page.
    return stats.inkMean > 130 ? 'deskew-contrast' : 'deskew';
  }
  // Contrast-stretch only genuinely faint ink (inkMean > 130 measured:
  // faint 171 helps, clean 30 / blur 110 are hurt by stretching).
  if (stats.inkMean > 130) return 'contrast';
  return 'raw';
}

/**
 * Apply a preprocessing mode. Returns {gray, mode (resolved), stats,
 * skewDeg, threshold}. Input is never mutated.
 */
export function preprocessGray(gray, width, height, mode = 'auto') {
  if (!PREPROCESS_MODES.includes(mode)) {
    throw new Error(`Unknown preprocessing mode: ${mode}`);
  }
  const stats = analyzeGray(gray, width, height);
  const needsSkew = mode === 'auto' || mode.startsWith('deskew');
  const skewDeg = needsSkew && !stats.blank ? estimateSkew(gray, width, height) : 0;
  const resolved = mode === 'auto' ? chooseAutoMode(stats, skewDeg) : mode;
  let work = gray;
  let threshold = null;
  if (resolved.startsWith('deskew') && Math.abs(skewDeg) >= 0.2) {
    work = rotateGray(work, width, height, -skewDeg);
  }
  if (resolved === 'contrast' || resolved === 'deskew-contrast') {
    work = contrastStretch(work);
  } else if (resolved === 'otsu' || resolved === 'deskew-otsu') {
    threshold = otsuThreshold(work);
    if (threshold !== null) work = binarize(work, threshold);
  } else if (resolved === 'adaptive') {
    work = adaptiveThreshold(work, width, height);
  }
  if (resolved !== 'raw') work = denoiseIsolated(work, width, height);
  return {
    gray: work === gray ? Uint8ClampedArray.from(gray) : work,
    mode: resolved, requestedMode: mode, stats, skewDeg, threshold,
  };
}

/**
 * Tesseract page segmentation mode choice. 3 = fully automatic,
 * 6 = uniform block, 11 = sparse text. Measured on corpus/validation:
 * sparse/isolated pages (श्री, क्ष, ळी, र्क, कं) read correctly with
 * PSM 6 and return EMPTY with PSM 11, so very low ink coverage selects
 * 6; everything else stays automatic (complex layout). PSM 11 remains
 * a manual option for scattered stamps/labels.
 */
export function choosePsm(stats, requested = 'auto') {
  if (requested !== 'auto') return String(requested);
  if (stats.blank) return '3';
  if (stats.inkRatio < 0.004) return '6';
  return '3';
}

/** Bilinear upscale of a grayscale buffer (Phase 4 table candidate:
 *  small table digits measured far better at 2x; whole-page upscale
 *  hurts prose/grid, so this is used selectively only). */
export function upscaleGray(gray, width, height, scale = 2) {
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const out = new Uint8ClampedArray(w * h);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(height - 1, y / scale);
    const y0 = Math.floor(sy);
    const y1 = Math.min(height - 1, y0 + 1);
    const fy = sy - y0;
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, x / scale);
      const x0 = Math.floor(sx);
      const x1 = Math.min(width - 1, x0 + 1);
      const fx = sx - x0;
      const i = y0 * width + x0;
      out[y * w + x] = Math.round(
        gray[i] * (1 - fx) * (1 - fy) + gray[i + (x1 - x0)] * fx * (1 - fy)
        + gray[i + (y1 - y0) * width] * (1 - fx) * fy
        + gray[i + (y1 - y0) * width + (x1 - x0)] * fx * fy,
      );
    }
  }
  return { gray: out, width: w, height: h };
}
