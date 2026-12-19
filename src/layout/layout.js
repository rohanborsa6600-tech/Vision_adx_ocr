// Structured layout reconstruction (Phase 5).
// Input: a normalized OCR page result (words/lines with bboxes) plus,
// optionally, the page grayscale image for ruling-line and non-text
// region analysis. Output: an ordered block model suitable for Phase 6
// DOCX reconstruction.
//
// Invariants (never violated, checked by completeness()):
// - No recognized word is silently dropped: every word lands in exactly
//   one block, one table cell, or the explicit 'unassigned' block.
// - Text is never invented, summarized or rewritten; classification only
//   labels blocks. Headers/footers/page numbers are marked, not deleted.
// - Every classification carries a confidence and the evidence used, so
//   uncertain structure is visible instead of guessed silently.

const median = (xs) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};
const hOf = (b) => Math.max(1, b.y1 - b.y0);
const wOf = (b) => Math.max(1, b.x1 - b.x0);
const cx = (b) => (b.x0 + b.x1) / 2;
const cy = (b) => (b.y0 + b.y1) / 2;
function union(boxes) {
  const bs = boxes.filter(Boolean);
  if (!bs.length) return null;
  return {
    x0: Math.min(...bs.map((b) => b.x0)), y0: Math.min(...bs.map((b) => b.y0)),
    x1: Math.max(...bs.map((b) => b.x1)), y1: Math.max(...bs.map((b) => b.y1)),
  };
}
const meanConf = (words) => {
  const cs = words.map((w) => w.confidence).filter(Number.isFinite);
  return cs.length ? cs.reduce((a, b) => a + b, 0) / cs.length : null;
};

/** Attach words to their best line (vertical overlap + horizontal fit). */
export function assignWordsToLines(lines, words) {
  const boxed = lines.filter((l) => l.bbox);
  const used = new Set();
  const out = lines.map((l) => ({ ...l, words: [] }));
  for (const w of words) {
    if (!w.bbox || !boxed.length) continue;
    let best = null; let bestScore = 0;
    for (const l of out) {
      if (!l.bbox) continue;
      const overlapY = Math.min(l.bbox.y1, w.bbox.y1) - Math.max(l.bbox.y0, w.bbox.y0);
      if (overlapY <= 0) continue;
      const insideX = cx(w.bbox) >= l.bbox.x0 - hOf(l.bbox)
        && cx(w.bbox) <= l.bbox.x1 + hOf(l.bbox);
      const score = overlapY / Math.min(hOf(l.bbox), hOf(w.bbox)) + (insideX ? 0.5 : 0);
      if (score > bestScore) { bestScore = score; best = l; }
    }
    if (best && bestScore > 0.4) { best.words.push(w); used.add(w); }
  }
  for (const l of out) l.words.sort((a, b) => (a.bbox?.x0 ?? 0) - (b.bbox?.x0 ?? 0));
  return { lines: out, unassigned: words.filter((w) => !used.has(w)) };
}

/**
 * Column segmentation by vertical gutter search on line boxes.
 * Full-width lines (headings/tables spanning the gutter) split the page
 * into horizontal bands; each band is column-ordered independently.
 * Returns lines annotated with column index, in reading order.
 */
export function detectColumns(lines, pageWidth) {
  const boxed = lines.filter((l) => l.bbox);
  if (boxed.length < 4 || !pageWidth) {
    return { columns: 1, gutters: [], ordered: lines.map((l) => ({ ...l, column: 0 })) };
  }
  const textBox = union(boxed.map((l) => l.bbox));
  const medH = median(boxed.map((l) => hOf(l.bbox)));
  const gutter = findGutter(boxed, textBox, medH);
  if (!gutter) {
    return { columns: 1, gutters: [], ordered: sortBand(lines).map((l) => ({ ...l, column: 0 })) };
  }
  const spanning = (l) => l.bbox && l.bbox.x0 < gutter.x0 && l.bbox.x1 > gutter.x1;
  // Bands separated by spanning lines, in y order.
  const sorted = [...lines].sort((a, b) => (a.bbox?.y0 ?? 1e9) - (b.bbox?.y0 ?? 1e9));
  const bands = [[]];
  for (const l of sorted) {
    if (spanning(l)) { bands.push([l], []); }
    else bands[bands.length - 1].push(l);
  }
  const ordered = [];
  for (const band of bands) {
    if (band.length === 1 && spanning(band[0])) {
      ordered.push({ ...band[0], column: 0, spanning: true });
      continue;
    }
    const left = band.filter((l) => !l.bbox || cx(l.bbox) < gutter.x0);
    const right = band.filter((l) => l.bbox && cx(l.bbox) >= gutter.x0);
    ordered.push(...sortBand(left).map((l) => ({ ...l, column: 0 })));
    ordered.push(...sortBand(right).map((l) => ({ ...l, column: 1 })));
  }
  return { columns: 2, gutters: [gutter], ordered };
}

function sortBand(lines) {
  return [...lines].sort((a, b) =>
    (a.bbox?.y0 ?? 1e9) - (b.bbox?.y0 ?? 1e9) || (a.bbox?.x0 ?? 0) - (b.bbox?.x0 ?? 0));
}

function findGutter(boxed, textBox, medH) {
  const width = wOf(textBox);
  const minGutter = Math.max(18, 1.2 * medH);
  // Candidate gutter: x-interval crossed by few lines, both sides populated.
  let best = null;
  const step = Math.max(4, Math.round(width / 200));
  for (let x = textBox.x0 + width * 0.2; x < textBox.x0 + width * 0.8; x += step) {
    const crossing = boxed.filter((l) => l.bbox.x0 < x && l.bbox.x1 > x);
    const left = boxed.filter((l) => cx(l.bbox) < x).length;
    const right = boxed.length - left;
    if (left < 2 || right < 2) continue;
    // Gutter width around x free of non-spanning line interiors.
    let gx0 = x; let gx1 = x;
    for (const l of boxed) {
      if (l.bbox.x1 <= x) gx0 = Math.max(gx0 === x ? textBox.x0 : gx0, Math.min(l.bbox.x1, x));
      if (l.bbox.x0 >= x) gx1 = Math.min(gx1 === x ? textBox.x1 : gx1, Math.max(l.bbox.x0, x));
    }
    const gw = gx1 - gx0;
    const score = gw - crossing.length * medH * 0.5;
    if (gw >= minGutter && (!best || score > best.score)) {
      best = { x0: gx0, x1: gx1, score, crossing: crossing.length };
    }
  }
  return best;
}

const LIST_RE = /^\s*(?:[•·▪◦*\-–—]|\d{1,3}[.)]|[०-९]{1,3}[.)]|[a-zA-Z][.)]|[अ-ह][.)]|\(\d{1,3}\)|\([०-९]{1,3}\))\s+/u;
const PAGE_NUM_RE = /^[\s\-–—|]*[0-9०-९]{1,4}[\s\-–—|]*$/u;
const FOOTNOTE_RE = /^\s*(?:[*†‡]|\d{1,2}[.)]|[०-९]{1,2}[.)])\s+/u;

export function classifyLine(line, ctx) {
  const { pageHeight, medH, textBox } = ctx;
  const text = line.text.trim();
  const words = text.split(/\s+/).filter(Boolean).length;
  if (!line.bbox || !pageHeight) return { type: 'paragraph', confidence: 0.4, evidence: ['no-bbox'] };
  const ratio = hOf(line.bbox) / medH;
  const topZone = line.bbox.y1 < pageHeight * 0.08;
  const bottomZone = line.bbox.y0 > pageHeight * 0.92;
  if ((topZone || bottomZone) && PAGE_NUM_RE.test(text)) {
    return { type: 'page-number', confidence: 0.9, evidence: ['margin-zone', 'digits-only'] };
  }
  if (topZone && ratio <= 1.1) return { type: 'header', confidence: 0.7, evidence: ['top-margin'] };
  if (bottomZone && ratio <= 1.1) return { type: 'footer', confidence: 0.7, evidence: ['bottom-margin'] };
  if (line.bbox.y0 > pageHeight * 0.8 && ratio <= 0.88 && FOOTNOTE_RE.test(text)) {
    return { type: 'footnote', confidence: 0.8, evidence: ['bottom-zone', 'small-type', 'marker'] };
  }
  if (ratio >= 1.35 && words <= 10) {
    const level = ratio >= 1.9 ? 1 : ratio >= 1.55 ? 2 : 3;
    return { type: 'heading', level, confidence: 0.85, evidence: [`size-ratio-${ratio.toFixed(2)}`, 'short-line'] };
  }
  const centered = textBox
    && Math.abs(cx(line.bbox) - cx(textBox)) < wOf(textBox) * 0.08
    && wOf(line.bbox) < wOf(textBox) * 0.75;
  if (ratio >= 1.15 && words <= 10 && centered) {
    return { type: 'heading', level: 3, confidence: 0.65, evidence: [`size-ratio-${ratio.toFixed(2)}`, 'centered'] };
  }
  if (LIST_RE.test(text)) {
    return { type: 'list-item', confidence: 0.85, evidence: ['list-marker'] };
  }
  const indent = textBox ? line.bbox.x0 - textBox.x0 : 0;
  const quoted = /^[“"«]/u.test(text) || indent > 2.2 * medH;
  if (quoted && indent > 1.2 * medH && wOf(line.bbox) < (textBox ? wOf(textBox) * 0.9 : Infinity)) {
    return { type: 'quotation', confidence: 0.6, evidence: ['indented'] };
  }
  return { type: 'paragraph', confidence: 0.75, evidence: ['body-size'] };
}

/** Ruling-line detection on grayscale: long horizontal/vertical ink runs. */
export function detectRulings(gray, width, height, inkBelow = 160) {
  const hRuns = []; const vRuns = [];
  const minH = Math.max(60, width * 0.12);
  const minV = Math.max(40, height * 0.05);
  for (let y = 0; y < height; y++) {
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const ink = x < width && gray[y * width + x] < inkBelow;
      if (ink && start < 0) start = x;
      if (!ink && start >= 0) {
        if (x - start >= minH) hRuns.push({ y, x0: start, x1: x });
        start = -1;
      }
    }
  }
  for (let x = 0; x < width; x++) {
    let start = -1;
    for (let y = 0; y <= height; y++) {
      const ink = y < height && gray[y * width + x] < inkBelow;
      if (ink && start < 0) start = y;
      if (!ink && start >= 0) {
        if (y - start >= minV) vRuns.push({ x, y0: start, y1: y });
        start = -1;
      }
    }
  }
  const cluster = (runs, key) => {
    const out = [];
    for (const r of runs.sort((a, b) => a[key] - b[key])) {
      const last = out[out.length - 1];
      if (last && Math.abs(r[key] - last[key]) <= 3) {
        last.x0 = Math.min(last.x0 ?? r.x0, r.x0 ?? last.x0);
        last.x1 = Math.max(last.x1 ?? r.x1, r.x1 ?? last.x1);
        last.y0 = Math.min(last.y0 ?? r.y0, r.y0 ?? last.y0);
        last.y1 = Math.max(last.y1 ?? r.y1, r.y1 ?? last.y1);
      } else out.push({ ...r });
    }
    return out;
  };
  return { horizontal: cluster(hRuns, 'y'), vertical: cluster(vRuns, 'x') };
}

/**
 * Erase ruling-line pixels before OCR (Phase 5): long straight rules
 * connect every cell's ink and badly hurt recognition, while the table
 * structure is recovered separately from the original image. Only
 * pixels on detected ruling segments are whitened; glyph strokes that
 * merely cross a rule lose at most the rule thickness.
 */
export function eraseRulings(gray, width, height) {
  const { horizontal, vertical } = detectRulings(gray, width, height);
  if (horizontal.length < 3 || vertical.length < 3) return null;
  const out = Uint8ClampedArray.from(gray);
  for (const r of horizontal) {
    for (let y = Math.max(0, r.y - 4); y <= Math.min(height - 1, r.y + 4); y++) {
      for (let x = Math.max(0, r.x0); x < Math.min(width, r.x1); x++) out[y * width + x] = 255;
    }
  }
  for (const r of vertical) {
    for (let x = Math.max(0, r.x - 4); x <= Math.min(width - 1, r.x + 4); x++) {
      for (let y = Math.max(0, r.y0); y < Math.min(height, r.y1); y++) out[y * width + x] = 255;
    }
  }
  return out;
}

/**
 * Ruled-table reconstruction. Returns null when no credible grid exists.
 * Merged cells: a vertical ruling missing across a row band means the
 * neighbouring cells merge (colSpan); text is assigned by word centre.
 */
export function detectRuledTable(gray, width, height, words) {
  if (!gray || !width || !height) return null;
  const { horizontal, vertical } = detectRulings(gray, width, height);
  if (horizontal.length < 3 || vertical.length < 3) return null;
  const rowsY = horizontal.map((r) => r.y).sort((a, b) => a - b);
  const colsX = vertical.map((r) => r.x).sort((a, b) => a - b);
  const bbox = { x0: colsX[0], y0: rowsY[0], x1: colsX[colsX.length - 1], y1: rowsY[rowsY.length - 1] };
  const inside = words.filter((w) => w.bbox
    && cx(w.bbox) > bbox.x0 && cx(w.bbox) < bbox.x1
    && cy(w.bbox) > bbox.y0 && cy(w.bbox) < bbox.y1);
  if (inside.length < 4) return null;
  const vAt = (x, y0, y1) => vertical.some((v) => Math.abs(v.x - x) <= 4
    && v.y0 <= y0 + 4 && v.y1 >= y1 - 4);
  // Phase 6: a horizontal ruling missing across a column band means
  // the cell continues into the next row (rowSpan / vertical merge).
  const hAt = (y, x0, x1) => horizontal.some((h) => Math.abs(h.y - y) <= 4
    && h.x0 <= x0 + 4 && h.x1 >= x1 - 4);
  const cells = [];
  const used = new Set();
  const covered = new Set();
  for (let r = 0; r < rowsY.length - 1; r++) {
    let c = 0;
    while (c < colsX.length - 1) {
      if (covered.has(`${r}:${c}`)) { c++; continue; }
      let span = 1;
      while (c + span < colsX.length - 1
        && !vAt(colsX[c + span], rowsY[r], rowsY[r + 1])) span++;
      let rowSpan = 1;
      while (r + rowSpan < rowsY.length - 1
        && !hAt(rowsY[r + rowSpan], colsX[c], colsX[c + span])) rowSpan++;
      for (let rr = r; rr < r + rowSpan; rr++) {
        for (let cc = c; cc < c + span; cc++) {
          if (rr !== r || cc !== c) covered.add(`${rr}:${cc}`);
        }
      }
      const cellBox = {
        x0: colsX[c], y0: rowsY[r],
        x1: colsX[c + span], y1: rowsY[r + rowSpan],
      };
      const cellWords = inside.filter((w) => !used.has(w)
        && cx(w.bbox) > cellBox.x0 && cx(w.bbox) < cellBox.x1
        && cy(w.bbox) > cellBox.y0 && cy(w.bbox) < cellBox.y1)
        .sort((a, b) => (Math.abs(a.bbox.y0 - b.bbox.y0)
          < 0.5 * Math.min(hOf(a.bbox), hOf(b.bbox))
          ? a.bbox.x0 - b.bbox.x0 : a.bbox.y0 - b.bbox.y0));
      cellWords.forEach((w) => used.add(w));
      cells.push({
        row: r, col: c, rowSpan, colSpan: span, bbox: cellBox,
        text: cellWords.map((w) => w.text).join(' '), words: cellWords,
        confidence: meanConf(cellWords),
      });
      c += span;
    }
  }
  return {
    type: 'table', bbox, rows: rowsY.length - 1, cols: colsX.length - 1,
    cells, words: inside, ruled: true, confidence: 0.9,
    text: cells.map((c) => c.text).filter(Boolean).join(' | '),
    evidence: ['ruling-lines'],
  };
}

/**
 * Whitespace-grid table inference for unruled tables: >=3 consecutive
 * lines whose word-cluster x-starts align into >=3 columns.
 */
export function detectWhitespaceTable(lines, medH) {
  const boxed = lines.filter((l) => l.bbox && l.words?.length >= 3);
  for (let i = 0; i + 2 < boxed.length; i++) {
    const group = boxed.slice(i, i + 3);
    // Rows must be vertically adjacent and cell gaps wide; ordinary
    // prose/list lines must never become a table (false-positive guard).
    const adjacent = group.every((l, j) => j === 0
      || l.bbox.y0 - group[j - 1].bbox.y1 < 1.1 * medH);
    if (!adjacent) continue;
    const starts = group.map((l) => clusterStarts(l.words, medH));
    if (starts.some((s) => s.length < 3)) continue;
    const wideGaps = group.every((l) => {
      const ws = [...l.words].filter((w) => w.bbox)
        .sort((a, b) => a.bbox.x0 - b.bbox.x0);
      const gaps = ws.slice(1).map((w, j) => w.bbox.x0 - ws[j].bbox.x1);
      return gaps.filter((g) => g > 1.1 * medH).length >= 2;
    });
    if (!wideGaps) continue;
    const cols = starts[0].filter((x) =>
      starts.every((s) => s.some((y) => Math.abs(y - x) < 1.5 * medH)));
    if (cols.length < 3) continue;
    let end = i + 3;
    while (end < boxed.length) {
      const s = clusterStarts(boxed[end].words, medH);
      if (s.length < 3 || !cols.every((x) => s.some((y) => Math.abs(y - x) < 1.5 * medH))) break;
      end++;
    }
    const tableLines = boxed.slice(i, end);
    const cells = [];
    tableLines.forEach((l, r) => {
      cols.forEach((x, c) => {
        const x1 = c + 1 < cols.length ? cols[c + 1] - medH * 0.5 : Infinity;
        const cellWords = l.words.filter((w) => w.bbox && cx(w.bbox) >= x - medH && cx(w.bbox) < x1);
        cells.push({
          row: r, col: c, rowSpan: 1, colSpan: 1,
          bbox: cellWords.length ? union(cellWords.map((w) => w.bbox)) : null,
          text: cellWords.map((w) => w.text).join(' '), words: cellWords,
          confidence: meanConf(cellWords),
        });
      });
    });
    const words = tableLines.flatMap((l) => l.words);
    return {
      table: {
        type: 'table', bbox: union(tableLines.map((l) => l.bbox)),
        rows: tableLines.length, cols: cols.length, cells, words,
        text: cells.map((c) => c.text).filter(Boolean).join(' | '),
        ruled: false, confidence: 0.6, evidence: ['whitespace-grid'],
      },
      lineSet: new Set(tableLines),
    };
  }
  return null;
}

function clusterStarts(words, medH) {
  const starts = [];
  for (const w of [...words].sort((a, b) => (a.bbox?.x0 ?? 0) - (b.bbox?.x0 ?? 0))) {
    if (!w.bbox) continue;
    if (!starts.some((s) => Math.abs(s - w.bbox.x0) < 1.5 * medH)) starts.push(w.bbox.x0);
  }
  return starts;
}

/**
 * Non-text (illustration) regions: large ink components on a downscaled
 * binary image that do not overlap recognized text lines.
 */
export function detectNonTextRegions(gray, width, height, textBoxes) {
  if (!gray || !width || !height) return [];
  const scale = Math.min(1, 500 / width);
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const ink = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.min(width - 1, Math.floor(x / scale));
      const sy = Math.min(height - 1, Math.floor(y / scale));
      ink[y * w + x] = gray[sy * width + sx] < 160 ? 1 : 0;
    }
  }
  const seen = new Uint8Array(w * h);
  const regions = [];
  const minArea = Math.max(400, w * h * 0.004);
  for (let i = 0; i < w * h; i++) {
    if (!ink[i] || seen[i]) continue;
    const stack = [i]; seen[i] = 1;
    let area = 0; let x0 = w; let y0 = h; let x1 = 0; let y1 = 0;
    while (stack.length) {
      const p = stack.pop();
      const px = p % w; const py = (p / w) | 0;
      area++; x0 = Math.min(x0, px); x1 = Math.max(x1, px);
      y0 = Math.min(y0, py); y1 = Math.max(y1, py);
      for (const q of [p - 1, p + 1, p - w, p + w]) {
        if (q < 0 || q >= w * h || seen[q] || !ink[q]) continue;
        if (Math.abs((q % w) - px) > 1) continue;
        seen[q] = 1; stack.push(q);
      }
    }
    if (area < minArea) continue;
    const bbox = {
      x0: x0 / scale, y0: y0 / scale, x1: (x1 + 1) / scale, y1: (y1 + 1) / scale,
    };
    const density = area / Math.max(1, (x1 - x0 + 1) * (y1 - y0 + 1));
    const overlapsText = textBoxes.some((b) => b
      && Math.min(b.x1, bbox.x1) - Math.max(b.x0, bbox.x0) > wOf(b) * 0.6
      && Math.min(b.y1, bbox.y1) - Math.max(b.y0, bbox.y0) > hOf(b) * 0.6);
    if (!overlapsText && density > 0.3
      && wOf(bbox) > width * 0.16 && hOf(bbox) > height * 0.07) {
      regions.push({
        type: 'illustration', bbox, confidence: 0.55,
        evidence: ['large-non-text-component', `density-${density.toFixed(2)}`],
        text: '', words: [], lines: [],
      });
    }
  }
  return regions;
}

/**
 * Build the structured page model from one OCR result.
 * @param {object} result normalizeOcrResult output
 * @param {object} [page] {width, height, gray} rendered page (gray optional)
 */
export function buildPageStructure(result, page = {}) {
  const words = result.words || [];
  const { lines: withWords, unassigned } = assignWordsToLines(result.lines || [], words);
  const boxed = withWords.filter((l) => l.bbox);
  const medH = median(boxed.map((l) => hOf(l.bbox))) || 20;
  const textBox = union(boxed.map((l) => l.bbox));
  const pageWidth = page.width || (textBox ? textBox.x1 * 1.05 : null);
  const pageHeight = page.height || (textBox ? textBox.y1 * 1.05 : null);
  const ctx = { pageHeight, medH, textBox };

  // Tables first: their lines leave the paragraph flow.
  const blocks = [];
  const tableLineSet = new Set();
  let table = page.gray
    ? detectRuledTable(page.gray, page.width, page.height, words) : null;
  if (table) {
    for (const l of withWords) {
      if (l.bbox && cx(l.bbox) > table.bbox.x0 && cx(l.bbox) < table.bbox.x1
        && cy(l.bbox) > table.bbox.y0 && cy(l.bbox) < table.bbox.y1) tableLineSet.add(l);
    }
  } else {
    const ws = detectWhitespaceTable(
      [...withWords].sort((a, b) => (a.bbox?.y0 ?? 0) - (b.bbox?.y0 ?? 0)), medH);
    if (ws) { table = ws.table; ws.lineSet.forEach((l) => tableLineSet.add(l)); }
  }

  const flowLines = withWords.filter((l) => !tableLineSet.has(l));
  const { columns, gutters, ordered } = detectColumns(flowLines, pageWidth);

  // Group ordered lines into blocks.
  let current = null;
  const flush = () => { if (current) { blocks.push(current); current = null; } };
  for (const line of ordered) {
    const cls = classifyLine(line, ctx);
    const prev = current?.lines[current.lines.length - 1];
    const gap = prev?.bbox && line.bbox ? line.bbox.y0 - prev.bbox.y1 : Infinity;
    const sameFlow = current
      && current.type === cls.type
      && (cls.type === 'paragraph' || cls.type === 'quotation' || cls.type === 'list-item')
      && current.column === (line.column ?? 0)
      && gap < 0.95 * medH;
    if (!sameFlow) {
      flush();
      current = {
        type: cls.type, level: cls.level ?? null, column: line.column ?? 0,
        confidence: cls.confidence, evidence: cls.evidence, lines: [],
      };
    }
    current.lines.push(line);
    if (cls.type === 'heading' || cls.type === 'page-number'
      || cls.type === 'header' || cls.type === 'footer') flush();
  }
  flush();

  for (const b of blocks) {
    b.bbox = union(b.lines.map((l) => l.bbox));
    b.words = b.lines.flatMap((l) => l.words || []);
    b.text = b.lines.map((l) => l.text).join('\n');
    b.confidence = b.confidence ?? meanConf(b.words);
    if (b.type === 'list-item') {
      b.type = 'list';
      // Phase 6: ordered (numbered/lettered) vs bullet, for DOCX
      // numbering. Marker text itself stays in item.rawText.
      b.ordered = b.lines.some((l) =>
        /^\s*(?:\d{1,3}[.)]|[०-९]{1,3}[.)]|[a-zA-Z][.)]|[अ-ह][.)]|\(\d{1,3}\)|\([०-९]{1,3}\))\s+/u
          .test(l.text));
      b.items = b.lines.map((l) => ({
        text: l.text.replace(LIST_RE, '').trim(), rawText: l.text,
        bbox: l.bbox, words: l.words || [],
      }));
    }
  }

  // Insert table + illustrations at their vertical position in the order.
  const extras = [];
  if (table) extras.push(table);
  if (page.gray) {
    extras.push(...detectNonTextRegions(
      page.gray, page.width, page.height, boxed.map((l) => l.bbox)));
  }
  for (const e of extras) {
    const idx = blocks.findIndex((b) => b.bbox && e.bbox && b.bbox.y0 > e.bbox.y1);
    if (idx < 0) blocks.push(e); else blocks.splice(idx, 0, e);
  }

  // Words in table cells were also line-assigned; remove duplicates from
  // flow blocks so completeness counts each word exactly once.
  if (table) {
    const inTable = new Set(table.words);
    for (const b of blocks) {
      if (b === table) continue;
      b.words = (b.words || []).filter((w) => !inTable.has(w));
      for (const l of b.lines || []) l.words = (l.words || []).filter((w) => !inTable.has(w));
    }
  }
  const assigned = new Set(blocks.flatMap((b) => b.words || []));
  const leftover = words.filter((w) => !assigned.has(w));
  if (leftover.length) {
    blocks.push({
      type: 'unassigned', column: 0, bbox: union(leftover.map((w) => w.bbox)),
      lines: [], words: leftover, text: leftover.map((w) => w.text).join(' '),
      confidence: meanConf(leftover), evidence: ['no-line-match'],
    });
  }
  // Margin blocks frame the page: headers first, footers/page numbers
  // last, regardless of column banding. Nothing is removed.
  const rank = (b) => {
    if (b.type === 'header') return 0;
    if (b.type === 'footer') return 2;
    if (b.type === 'page-number') {
      return b.bbox && pageHeight && b.bbox.y0 < pageHeight / 2 ? 0 : 2;
    }
    return 1;
  };
  blocks.sort((a, b) => rank(a) - rank(b));
  blocks.forEach((b, i) => { b.order = i; });

  return {
    page: result.page ?? null, width: pageWidth, height: pageHeight,
    columns, gutters, blocks,
    completeness: completeness(words, blocks),
  };
}

export function completeness(words, blocks) {
  const seen = new Map();
  for (const b of blocks) {
    for (const w of b.words || []) seen.set(w, (seen.get(w) || 0) + 1);
  }
  const missing = words.filter((w) => !seen.has(w));
  const duplicated = words.filter((w) => (seen.get(w) || 0) > 1);
  return {
    totalWords: words.length,
    assignedWords: words.length - missing.length,
    missing: missing.map((w) => w.text),
    duplicated: duplicated.map((w) => w.text),
    ok: missing.length === 0 && duplicated.length === 0,
  };
}

/**
 * Multi-page structured document. Repeated margin text across pages is
 * marked as running header/footer (kept, never deleted).
 */
export function buildDocumentStructure(pageStructures) {
  const marginCounts = new Map();
  for (const p of pageStructures) {
    for (const b of p.blocks) {
      if (b.type === 'header' || b.type === 'footer') {
        const key = `${b.type}:${b.text.trim()}`;
        marginCounts.set(key, (marginCounts.get(key) || 0) + 1);
      }
    }
  }
  for (const p of pageStructures) {
    for (const b of p.blocks) {
      if ((b.type === 'header' || b.type === 'footer')
        && marginCounts.get(`${b.type}:${b.text.trim()}`) >= 2) {
        b.repeated = true;
        b.confidence = Math.max(b.confidence ?? 0, 0.9);
        b.evidence = [...(b.evidence || []), 'repeated-across-pages'];
      }
    }
  }
  return {
    schema: 'vision-adx-ocr/structure@1',
    pages: pageStructures,
    outline: pageStructures.flatMap((p) => p.blocks
      .filter((b) => b.type === 'heading')
      .map((b) => ({ page: p.page, level: b.level, text: b.text }))),
  };
}
