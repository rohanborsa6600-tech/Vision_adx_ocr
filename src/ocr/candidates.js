// Candidate-pass comparison (Phase 4). A second OCR pass with a
// different language set / preprocessing may read a word the primary
// pass got wrong (measured: mar has no ङ/ऋ/ॐ in its unicharset, so
// वाङ्मय/ऋतू/ॐ need hin/san candidates; mixed English needs eng).
// Replacement is evidence-based only: a word is replaced solely when
// it is suspect (low confidence or structurally invalid) AND the
// candidate word, aligned by bounding-box overlap, scores clearly
// higher (confidence minus Unicode/script validity penalties).
// No dictionary, no invented text: every output word comes from an
// actual OCR pass, and every replacement is recorded transparently
// in result.replacements with the original word kept there.

export const SUSPECT_CONFIDENCE = 90;
export const PAGE_TRIGGER_CONFIDENCE = 85;
export const PROSE_MARGIN = 5;
export const GRID_MARGIN = 10;

const COMBINING = /^[\u0900-\u0902\u093A\u093C\u093E-\u0940\u0941-\u0948\u0949-\u094C\u094D\u0951-\u0957\u0962\u0963]$/u;
const VIRAMA = '\u094D';

/** Structural validity penalty for one OCR word (0 = clean). */
export function wordPenalty(text) {
  const value = String(text ?? '');
  const chars = [...value];
  let penalty = 0;
  chars.forEach((ch, i) => {
    if (COMBINING.test(ch) && (i === 0 || /\s/u.test(chars[i - 1]))) penalty += 25;
    if (ch === VIRAMA && i === chars.length - 1) penalty += 25;
    if (ch === '\u200C' || ch === '\u200D') penalty += 8;
  });
  const hasDevanagari = /[\u0900-\u097F]/u.test(value);
  const hasLatin = /[A-Za-z]/u.test(value);
  if (hasDevanagari && hasLatin) penalty += 20;
  if (/[/?\\|@#$^*_=+<>~`]/u.test(value)) penalty += 15;
  return penalty;
}

export function scoreWord(word) {
  const confidence = Number.isFinite(word?.confidence) ? word.confidence : 0;
  return confidence - wordPenalty(word?.text);
}

export function isSuspectWord(word) {
  return !Number.isFinite(word?.confidence)
    || word.confidence < SUSPECT_CONFIDENCE
    || wordPenalty(word?.text) > 0;
}

/** Garbage that suggests a script the primary languages cannot read. */
export function isGarbageWord(word) {
  const text = String(word?.text ?? '');
  const hasDevanagari = /[\u0900-\u097F]/u.test(text);
  const hasLatin = /[A-Za-z]/u.test(text);
  const lowConfidence = !Number.isFinite(word?.confidence)
    || word.confidence < 60;
  if (hasDevanagari && hasLatin) return true;
  // e.g. "(017655" / "1॥0004/" where English words were misread;
  // a lone symbol inside a Devanagari word (अ/प) is not English.
  return lowConfidence && /[A-Za-z0-9]/u.test(text)
    && (!hasDevanagari || /[0-9]/u.test(text));
}

/** Should candidate passes run for this page at all? Clean pages
 *  (every word confident and valid) skip them entirely: no time cost,
 *  no regression risk. */
export function pageNeedsCandidates(words) {
  return (words || []).some((w) => w.text
    && (!Number.isFinite(w.confidence)
      || w.confidence < PAGE_TRIGGER_CONFIDENCE
      || wordPenalty(w.text) > 0));
}

function overlapArea(a, b) {
  if (!a || !b) return 0;
  const x = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0));
  const y = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0));
  return x * y;
}

/**
 * Sequentially merge candidate pages into the base word list.
 * @param {Array} baseWords words with {text, confidence, bbox}
 * @param {Array<{name:string, words:Array, scale?:number}>} candidates
 *   scale maps candidate bbox coordinates into base coordinates
 *   (0.5 for a 2x-upscaled candidate pass).
 * @param {{margin?:number}} options
 * @returns {{words:Array, replacements:Array}} replacements record
 *   {from, to, source, fromConfidence, toConfidence} for transparency.
 */
export function mergeCandidates(baseWords, candidates, { margin = PROSE_MARGIN } = {}) {
  const words = (baseWords || []).map((w) => ({ ...w }));
  const replacements = [];
  for (const candidate of candidates || []) {
    const scale = candidate.scale || 1;
    for (const raw of candidate.words || []) {
      if (!raw.text || !raw.bbox) continue;
      const cand = scale === 1 ? raw : {
        ...raw,
        bbox: {
          x0: raw.bbox.x0 * scale, y0: raw.bbox.y0 * scale,
          x1: raw.bbox.x1 * scale, y1: raw.bbox.y1 * scale,
        },
      };
      let best = -1;
      let bestOverlap = 0;
      words.forEach((w, i) => {
        const ov = overlapArea(w.bbox, cand.bbox);
        if (ov > bestOverlap) { bestOverlap = ov; best = i; }
      });
      if (best < 0 || !words[best].bbox) continue;
      const area = (words[best].bbox.x1 - words[best].bbox.x0)
        * (words[best].bbox.y1 - words[best].bbox.y0);
      if (area <= 0 || bestOverlap < 0.3 * area) continue;
      const current = words[best];
      if (!isSuspectWord(current) || cand.text === current.text) continue;
      // Phase 7: never accept a candidate that merely appends
      // trailing punctuation to the current word (e.g. पयः -> पयः॥).
      // Candidate passes segment danda/periods inconsistently; the
      // appended mark is segmentation noise, not recognition
      // evidence, and it duplicates the standalone punctuation
      // token that follows in the base pass.
      if (cand.text.startsWith(current.text)
        && /^[।॥.,;:!?।॥]+$/u.test(cand.text.slice(current.text.length))) continue;
      if (scoreWord(cand) >= scoreWord(current) + margin) {
        replacements.push({
          from: current.text,
          to: cand.text,
          source: candidate.name,
          fromConfidence: Number.isFinite(current.confidence)
            ? Math.round(current.confidence) : null,
          toConfidence: Number.isFinite(cand.confidence)
            ? Math.round(cand.confidence) : null,
        });
        words[best] = { ...cand, bbox: current.bbox };
      }
    }
  }
  return { words, replacements };
}

/**
 * Rebuild page text after replacements, preserving the original
 * layout (line breaks, table spacing) by substituting tokens in
 * place when the token stream aligns with the word list. Falls back
 * to joining merged words when alignment is not trustworthy.
 */
export function rebuildText(originalText, baseWords, mergedWords) {
  const text = String(originalText ?? '');
  const parts = text.split(/(\s+)/u);
  const tokenIndexes = [];
  parts.forEach((part, i) => { if (part && !/^\s+$/u.test(part)) tokenIndexes.push(i); });
  if (tokenIndexes.length === baseWords.length
    && tokenIndexes.length === mergedWords.length) {
    let matches = 0;
    tokenIndexes.forEach((partIndex, i) => {
      if (parts[partIndex] === baseWords[i].text) matches++;
    });
    if (matches >= Math.ceil(tokenIndexes.length * 0.8)) {
      tokenIndexes.forEach((partIndex, i) => { parts[partIndex] = mergedWords[i].text; });
      return parts.join('');
    }
  }
  return mergedWords.map((w) => w.text).join(' ');
}
