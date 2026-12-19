// Normalize raw Tesseract output into an honest page result (Phase 3).
// Rules carried from the Phase 0 audit:
// - Text without bounding boxes is kept, never dropped.
// - Empty text never reports 100% (or any) confidence: confidence=null.
// - Reading order is derived from line boxes (top-to-bottom, then
//   left-to-right within a row band) when boxes exist; otherwise the
//   engine's own text order is preserved verbatim.
// - Unicode problems are reported, never silently rewritten.
import { validateDevanagari, normalizeNFC } from '../core/unicode.js';
import { assertHonestResult } from './engine-interface.js';

export const LOW_CONFIDENCE = 60;

function validBbox(b) {
  return b && [b.x0, b.y0, b.x1, b.y1].every(Number.isFinite)
    && b.x1 > b.x0 && b.y1 > b.y0;
}

export function extractWords(data) {
  return (Array.isArray(data?.words) ? data.words : [])
    .map(cleanWord).filter(Boolean);
}

function cleanWord(w) {
  const text = String(w?.text ?? '').trim();
  if (!text) return null;
  return {
    text,
    confidence: Number.isFinite(w.confidence) ? w.confidence : null,
    bbox: validBbox(w.bbox) ? { ...w.bbox } : null,
  };
}

/** Sort lines into reading order: row bands top-to-bottom, x within band. */
export function readingOrder(lines) {
  const boxed = lines.filter((l) => l.bbox);
  const unboxed = lines.filter((l) => !l.bbox);
  if (!boxed.length) return lines;
  const sorted = [...boxed].sort((a, b) => a.bbox.y0 - b.bbox.y0 || a.bbox.x0 - b.bbox.x0);
  const rows = [];
  for (const line of sorted) {
    const h = Math.max(1, line.bbox.y1 - line.bbox.y0);
    const row = rows.find((r) => Math.abs(r.y0 - line.bbox.y0) < 0.6 * h);
    if (row) { row.lines.push(line); row.y0 = Math.min(row.y0, line.bbox.y0); }
    else rows.push({ y0: line.bbox.y0, lines: [line] });
  }
  const ordered = rows
    .sort((a, b) => a.y0 - b.y0)
    .flatMap((r) => r.lines.sort((a, b) => a.bbox.x0 - b.bbox.x0));
  // Unboxed lines keep their relative place at the end rather than vanish.
  return [...ordered, ...unboxed];
}

/**
 * @param {object} data  Tesseract.js result data ({text, confidence,
 *   words, lines, blocks} — any of words/lines/blocks may be missing).
 * @param {object} [meta] {page, blank, mode, psm, skewDeg, languages, ms}
 */
export function normalizeOcrResult(data, meta = {}) {
  const rawText = typeof data?.text === 'string' ? data.text : '';
  const words = extractWords(data);

  // Lines: prefer engine lines; fall back to grouping words; fall back
  // to the plain text (bbox-less text is preserved as unboxed lines).
  let lines = (Array.isArray(data?.lines) ? data.lines : [])
    .map((l) => ({
      text: String(l?.text ?? '').trim(),
      confidence: Number.isFinite(l?.confidence) ? l.confidence : null,
      bbox: validBbox(l?.bbox) ? { ...l.bbox } : null,
    }))
    .filter((l) => l.text);
  if (!lines.length && words.length) {
    lines = [{ text: words.map((w) => w.text).join(' '), confidence: null, bbox: null }];
  }
  if (!lines.length && rawText.trim()) {
    lines = rawText.split(/\r?\n/).map((t) => t.trim()).filter(Boolean)
      .map((text) => ({ text, confidence: null, bbox: null }));
  }
  lines = readingOrder(lines);

  // Canonical text: engine text when present (it carries punctuation and
  // spacing words may lose); otherwise reconstructed from lines.
  const text = normalizeNFC(rawText.trim() ? rawText.replace(/\s+\n/g, '\n').trim()
    : lines.map((l) => l.text).join('\n'));

  let confidence = null;
  if (text.trim()) {
    const wordConfs = words.map((w) => w.confidence).filter(Number.isFinite);
    if (wordConfs.length) {
      confidence = wordConfs.reduce((a, b) => a + b, 0) / wordConfs.length;
    } else if (Number.isFinite(data?.confidence)) {
      confidence = data.confidence;
    }
    if (confidence !== null) confidence = Math.max(0, Math.min(100, confidence));
  }

  const result = {
    page: meta.page ?? null,
    text,
    confidence,
    words,
    lines,
    lowConfidenceWords: words.filter(
      (w) => w.confidence !== null && w.confidence < LOW_CONFIDENCE,
    ),
    blank: Boolean(meta.blank) || text.trim() === '',
    unicode: validateDevanagari(text),
    languages: meta.languages ?? [],
    mode: meta.mode ?? null,
    psm: meta.psm ?? null,
    skewDeg: meta.skewDeg ?? 0,
    ms: meta.ms ?? null,
    replacements: meta.replacements ?? [],
    passes: meta.passes ?? [],
  };
  return assertHonestResult(result);
}
