// OCR progress ETA + large-document warnings (Phase 7.1).
// Pure logic, unit-tested. The reference rate comes from the Phase 7
// measured full run: 251 pages in 23.9 minutes (~5.7 s/page) on
// headless Chromium; an iPad will differ, so every pre-run number is
// labelled an estimate (अंदाज) and the live ETA switches to the
// measured average as soon as pages complete.

export const REFERENCE_SECONDS_PER_PAGE = (23.9 * 60) / 251; // ≈5.71
export const LARGE_DOC_PAGES = 50;
export const VERY_LARGE_DOC_PAGES = 100;

/** Estimated seconds for `pages` at `secondsPerPage` (reference default). */
export function estimateSeconds(pages, secondsPerPage = REFERENCE_SECONDS_PER_PAGE) {
  if (!Number.isFinite(pages) || pages <= 0) return 0;
  return pages * secondsPerPage;
}

/** mm:ss under an hour, h:mm:ss above; rounds up so ETA never reads 00:00 early. */
export function formatDuration(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const total = Math.ceil(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

/**
 * Warning for OCR-all on a large document, or null when small.
 * Message states the estimate basis and cancel/resume behaviour:
 * cancelling keeps finished pages, and pressing OCR-all again
 * resumes with only the unfinished pages.
 */
export function largeDocWarning(pageCount) {
  if (!Number.isFinite(pageCount) || pageCount <= LARGE_DOC_PAGES) return null;
  const level = pageCount > VERY_LARGE_DOC_PAGES ? 'very-large' : 'large';
  const est = formatDuration(estimateSeconds(pageCount));
  const messageMr = `मोठा दस्तऐवज: ${pageCount} पाने. अंदाजे वेळ ~${est} `
    + `(अंदाज — २५१ पाने/२३.९ मि या मोजमापावर आधारित; तुमच्या उपकरणावर `
    + `वेगळा असू शकतो). रद्द केल्यास पूर्ण झालेली पाने तशीच राहतात; `
    + `“सर्व पाने OCR करा” पुन्हा दाबल्यास उरलेली पानेच पुढे चालतात. `
    + `तरी सर्व पाने OCR करू?`;
  const messageEn = `Large document: ${pageCount} pages, estimated ~${est} `
    + `(estimate based on 251 pages / 23.9 min; your device may differ). `
    + `Cancelling keeps finished pages; pressing “OCR all pages” again `
    + `resumes with the remaining pages only. Continue?`;
  return { level, pageCount, estimateSeconds: estimateSeconds(pageCount),
    messageMr, messageEn };
}

/**
 * Live ETA tracker. Before the first page completes, remaining time
 * uses the reference rate; afterwards the measured average.
 * Times are milliseconds (injectable for tests).
 */
export class EtaTracker {
  constructor(totalPages, startedAtMs) {
    this.total = Math.max(0, totalPages | 0);
    this.startedAt = startedAtMs;
    this.done = 0;
    this.lastDoneAt = null;
  }

  pageDone(nowMs) {
    this.done = Math.min(this.total, this.done + 1);
    this.lastDoneAt = nowMs;
    return this.snapshot(nowMs);
  }

  snapshot(nowMs) {
    const elapsedMs = Math.max(0, nowMs - this.startedAt);
    const remaining = Math.max(0, this.total - this.done);
    const avgMsPerPage = this.done > 0 && this.lastDoneAt !== null
      ? (this.lastDoneAt - this.startedAt) / this.done
      : null;
    const etaMs = remaining === 0 ? 0
      : avgMsPerPage !== null
        ? avgMsPerPage * remaining
        : REFERENCE_SECONDS_PER_PAGE * 1000 * remaining;
    return {
      done: this.done, total: this.total, remaining,
      elapsedMs, avgMsPerPage, etaMs,
      elapsed: formatDuration(elapsedMs / 1000),
      avgPerPage: avgMsPerPage === null ? null
        : formatDuration(avgMsPerPage / 1000),
      eta: formatDuration(etaMs / 1000),
      estimated: avgMsPerPage === null,
    };
  }
}
