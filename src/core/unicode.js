// Devanagari Unicode validation utilities (foundation for Phase 4/5).
// These never rewrite text silently; they only report findings.

const DEVANAGARI = /[\u0900-\u097F]/u;
// Combining marks that must follow a base character (matras, signs, virama).
const COMBINING = /^[\u0900-\u0902\u093A\u093C\u093E-\u0940\u0941-\u0948\u0949-\u094C\u094D\u0951-\u0957\u0962\u0963]$/u;
const VIRAMA = '\u094D';
const ZWJ = '\u200D';
const ZWNJ = '\u200C';

export function normalizeNFC(text) {
  return String(text).normalize('NFC');
}

export function isDevanagariChar(ch) {
  return DEVANAGARI.test(ch);
}

/**
 * Inspect text for structural Unicode problems.
 * @returns {{ok:boolean, issues:Array<{index:number,kind:string,char:string}>}}
 */
export function validateDevanagari(text) {
  const issues = [];
  const chars = [...String(text)];
  chars.forEach((ch, i) => {
    if (COMBINING.test(ch)) {
      const prev = chars[i - 1];
      if (prev === undefined || /\s/u.test(prev)) {
        issues.push({ index: i, kind: 'detached-combining-mark', char: ch });
      }
    }
    if (ch === VIRAMA && i === chars.length - 1) {
      issues.push({ index: i, kind: 'trailing-virama', char: ch });
    }
    if ((ch === ZWJ || ch === ZWNJ) && (i === 0 || i === chars.length - 1)) {
      issues.push({ index: i, kind: 'edge-joiner', char: ch });
    }
  });
  return { ok: issues.length === 0, issues };
}

export function countDevanagari(text) {
  return [...String(text)].filter(isDevanagariChar).length;
}
