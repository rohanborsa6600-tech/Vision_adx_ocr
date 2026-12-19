// OCR accuracy metrics (Phase 3). Normalization matches the Phase 0.1
// baseline exactly so numbers stay comparable: NFC, then collapse all
// whitespace runs to one space and trim. CER/WER are codepoint/word
// Levenshtein edit distance divided by reference length.

export function normalizeForMetric(text) {
  return String(text ?? '').normalize('NFC').replace(/\s+/gu, ' ').trim();
}

export function levenshtein(a, b) {
  const A = Array.isArray(a) ? a : [...a];
  const B = Array.isArray(b) ? b : [...b];
  if (!A.length) return B.length;
  if (!B.length) return A.length;
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[B.length];
}

/**
 * @returns {{cer:number|null, wer:number|null, charEdits:number,
 *   refChars:number, wordEdits:number, refWords:number}}
 * cer/wer are null when the reference is empty (blank page): accuracy
 * is undefined there, never reported as 0% or 100%.
 */
export function cerWer(reference, hypothesis) {
  const ref = normalizeForMetric(reference);
  const hyp = normalizeForMetric(hypothesis);
  const refWords = ref ? ref.split(' ') : [];
  const hypWords = hyp ? hyp.split(' ') : [];
  const charEdits = levenshtein(ref, hyp);
  const wordEdits = levenshtein(refWords, hypWords);
  return {
    cer: ref.length ? charEdits / [...ref].length : null,
    wer: refWords.length ? wordEdits / refWords.length : null,
    charEdits, refChars: [...ref].length,
    wordEdits, refWords: refWords.length,
  };
}

/** Aggregate per-case cerWer results into corpus totals (micro-average). */
export function aggregateMetrics(cases) {
  let charEdits = 0; let refChars = 0; let wordEdits = 0; let refWords = 0;
  for (const c of cases) {
    charEdits += c.charEdits; refChars += c.refChars;
    wordEdits += c.wordEdits; refWords += c.refWords;
  }
  return {
    charEdits, refChars, wordEdits, refWords,
    cer: refChars ? charEdits / refChars : null,
    wer: refWords ? wordEdits / refWords : null,
  };
}
