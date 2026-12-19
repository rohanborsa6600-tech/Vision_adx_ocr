// Local Tesseract.js OCR engine (Phase 3, Phase 4 candidate passes).
// Fully self-hosted: library, worker, WASM core and traineddata all
// load from vendor/ on this origin under strict CSP (connect-src
// 'self' blob:). No CDN, no cloud OCR, no document transfer.
// cacheMethod 'none' keeps traineddata out of web storage. Worker
// count is device-profile bound (Phase 7.1): standard = primary +
// two cached candidate sets; constrained (iPad/low-memory) =
// primary + one, with periodic worker recycling between pages.
//
// Phase 4: when the primary pass leaves suspect words, selective
// candidate passes run — alternate languages (mar+hin for ऋ, san
// for ङ/ॐ, +eng for mixed-English garbage), adaptive preprocessing,
// 2x upscale for table-like pages, mar+hin/hin for glyph grids. A
// candidate word replaces the primary only on clear score evidence
// (candidates.js); replacements are recorded, never silent, and no
// dictionary/invented text is used. Clean pages skip candidates.
import { OcrEngine } from './engine-interface.js';
import { OcrError, ErrorCodes } from '../core/errors.js';
import { languageByCode } from '../core/config.js';
import { currentDeviceProfile } from '../core/device-profile.js';
import { preprocessGray, choosePsm, upscaleGray } from './preprocess.js';
import { analyzeGrid, expandGrid, layoutPsm } from './grid.js';
import { eraseRulings } from '../layout/layout.js';
import { normalizeOcrResult, extractWords } from './result.js';
import {
  mergeCandidates, rebuildText, pageNeedsCandidates, isGarbageWord,
  isSuspectWord, PROSE_MARGIN, GRID_MARGIN,
} from './candidates.js';

const VENDOR = new URL('../../vendor/ocr/', import.meta.url);
const WORKER_WRAPPER = new URL('./worker-wrapper.js', import.meta.url);
// Isolated akshara cells: nukta/joiner/stress insertions are a
// measured grid error class (Phase 4), blacklisted for grid only.
const GRID_BLACKLIST = '\u093C\u200C\u200D\u0951\u0952';

/** Validate a language selection against the bundled models. */
export function validateLanguages(codes) {
  const list = [...new Set((codes || []).map((c) => String(c).trim()).filter(Boolean))];
  if (!list.length) {
    throw new OcrError(ErrorCodes.LANGUAGE_UNAVAILABLE,
      'किमान एक भाषा निवडा. (Select at least one language.)');
  }
  for (const code of list) {
    const lang = languageByCode(code);
    if (!lang) {
      throw new OcrError(ErrorCodes.LANGUAGE_UNAVAILABLE,
        `अज्ञात भाषा: ${code}. (Unknown language: ${code}.)`);
    }
    if (!lang.available) {
      throw new OcrError(ErrorCodes.LANGUAGE_UNAVAILABLE,
        `${lang.label} model अजून उपलब्ध नाही — ${lang.asset} हे self-hosted `
        + 'asset जोडल्याशिवाय OCR चालणार नाही. '
        + `(${lang.label} model not bundled; self-host ${lang.asset} first.)`);
    }
  }
  return list;
}

let libraryPromise = null;
function loadLibrary() {
  if (globalThis.Tesseract) return Promise.resolve(globalThis.Tesseract);
  if (!libraryPromise) {
    libraryPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('tesseract.min.js', VENDOR).href;
      script.onload = () => (globalThis.Tesseract
        ? resolve(globalThis.Tesseract)
        : reject(new Error('Tesseract library loaded without global')));
      script.onerror = () => reject(new Error('Could not load local OCR library'));
      document.head.appendChild(script);
    });
  }
  return libraryPromise;
}

function remapLines(lines, words) {
  const boxed = (lines || []).filter((l) => l.bbox);
  if (!boxed.length) {
    return words.length
      ? [{ text: words.map((w) => w.text).join(' '), confidence: null, bbox: null }]
      : [];
  }
  return boxed.map((line) => {
    const inside = words.filter((w) => w.bbox
      && w.bbox.x0 >= line.bbox.x0 - 2 && w.bbox.x1 <= line.bbox.x1 + 2
      && w.bbox.y0 >= line.bbox.y0 - 2 && w.bbox.y1 <= line.bbox.y1 + 2);
    if (!inside.length) return line;
    const confs = inside.map((w) => w.confidence).filter(Number.isFinite);
    return {
      text: inside.map((w) => w.text).join(' '),
      confidence: confs.length
        ? confs.reduce((a, b) => a + b, 0) / confs.length : null,
      bbox: line.bbox,
    };
  });
}

export class TesseractOcrEngine extends OcrEngine {
  // profile/workerFactory are injectable for unit tests; production
  // detects the device profile (iPad Safari => constrained).
  constructor({ onProgress, profile, workerFactory } = {}) {
    super();
    this.onProgress = onProgress || (() => {});
    this.profile = profile || currentDeviceProfile().profile;
    this.workerFactory = workerFactory || null;
    this.worker = null;
    this.languages = [];
    this.candidates = new Map(); // key -> worker, LRU, profile-capped
    this.cancelled = false;
    this.busy = false;
    this.cancelReject = null; // settles in-flight recognize on cancel
    this.pagesSinceCandidateRecycle = 0;
    this.pagesSincePrimaryRecycle = 0;
  }

  async createWorker(langs) {
    if (this.workerFactory) return this.workerFactory(langs);
    const Tesseract = await loadLibrary();
    return Tesseract.createWorker(langs.join('+'), 1, {
      // Wrapper decodes the self-hosted Sanskrit .b64 asset inside
      // the worker; workerBlobURL false keeps its relative
      // importScripts of the vendor worker valid.
      workerPath: WORKER_WRAPPER.href,
      workerBlobURL: false,
      corePath: VENDOR.href,
      langPath: VENDOR.href,
      gzip: true,
      cacheMethod: 'none',
      logger: (m) => this.onProgress({
        status: m.status,
        progress: typeof m.progress === 'number' ? m.progress : null,
      }),
    });
  }

  async init(languages = ['mar']) {
    const langs = validateLanguages(languages);
    if (this.worker && langs.join('+') === this.languages.join('+')) return;
    await this.terminate();
    this.cancelled = false;
    this.worker = await this.createWorker(langs);
    this.languages = langs;
  }

  async workerFor(langs) {
    const key = langs.join('+');
    if (key === this.languages.join('+')) return this.worker;
    const cached = this.candidates.get(key);
    if (cached) {
      this.candidates.delete(key);
      this.candidates.set(key, cached); // LRU refresh
      return cached;
    }
    const worker = await this.createWorker(langs);
    if (this.cancelled) {
      // Created while cancel terminated the known workers: do not
      // leak it into the cache.
      try { await worker.terminate(); } catch { /* already gone */ }
      throw new OcrError(ErrorCodes.OCR_CANCELLED, 'OCR रद्द केला. (OCR cancelled.)');
    }
    this.candidates.set(key, worker);
    while (this.candidates.size > this.profile.maxCachedCandidateWorkers) {
      const [oldKey, oldWorker] = this.candidates.entries().next().value;
      this.candidates.delete(oldKey);
      try { await oldWorker.terminate(); } catch { /* already gone */ }
    }
    return worker;
  }

  async recognizeOnce(worker, gray, width, height, psm, dpi, canvasFactory, extra = {}) {
    // Tesseract.js: terminating a worker settles neither a pending
    // recognize() nor a pending setParameters() promise, so race
    // the whole pass against cancellation (Phase 5 found the
    // recognize() case; Phase 7.1 iPad-profile smoke found cancel
    // during setParameters hanging the UI with busy=true).
    const cancelled = new Promise((_, reject) => { this.cancelReject = reject; });
    let canvas = null;
    const pass = (async () => {
      await worker.setParameters({
        tessedit_pageseg_mode: String(psm),
        preserve_interword_spaces: '1',
        user_defined_dpi: String(dpi),
        tessedit_char_blacklist: '',
        ...extra,
      });
      if (this.cancelled) {
        throw new OcrError(ErrorCodes.OCR_CANCELLED, 'OCR रद्द केला. (OCR cancelled.)');
      }
      canvas = canvasFactory(gray, width, height);
      const { data } = await worker.recognize(canvas);
      return data;
    })();
    pass.catch(() => {}); // race loser must not surface as unhandled
    let data;
    try {
      data = await Promise.race([pass, cancelled]);
    } finally {
      this.cancelReject = null;
      // Free the RGBA canvas backing store promptly (Phase 7.1);
      // on cancel the worker is terminated, so nothing reads it.
      try { canvasFactory.release?.(canvas); } catch { /* already gone */ }
    }
    if (this.cancelled) {
      throw new OcrError(ErrorCodes.OCR_CANCELLED, 'OCR रद्द केला. (OCR cancelled.)');
    }
    return data;
  }

  /** Run planned candidate passes, merging on evidence each time.
   *  A failed candidate never fails the page; it is recorded. */
  async runCandidates(baseWords, plan, { margin, dpi, canvasFactory }) {
    let words = baseWords;
    const replacements = [];
    const passes = [];
    for (const step of plan) {
      if (this.cancelled) {
        throw new OcrError(ErrorCodes.OCR_CANCELLED, 'OCR रद्द केला. (OCR cancelled.)');
      }
      if (!words.some(isSuspectWord)) break;
      const t0 = performance.now();
      try {
        const worker = await this.workerFor(step.langs);
        const data = await this.recognizeOnce(worker, step.gray, step.width,
          step.height, step.psm, dpi, canvasFactory, step.extra || {});
        const merged = mergeCandidates(words, [{
          name: step.name, words: extractWords(data), scale: step.scale || 1,
        }], { margin });
        words = merged.words;
        replacements.push(...merged.replacements);
        passes.push({
          name: step.name, langs: step.langs,
          ms: Math.round(performance.now() - t0),
          replaced: merged.replacements.length,
        });
      } catch (err) {
        if (err instanceof OcrError) throw err;
        passes.push({
          name: step.name, langs: step.langs,
          ms: Math.round(performance.now() - t0),
          replaced: 0, error: String(err?.message || err),
        });
      } finally {
        step.gray = null; // release candidate gray buffer (Phase 7.1)
      }
    }
    return { words, replacements, passes };
  }

  /**
   * Between-pages worker recycling (constrained profile): terminate
   * cached candidate workers every N pages and recreate the primary
   * every M pages, bounding WASM heap growth over a long book. Same
   * models/parameters, so recognition output is unchanged. A failed
   * primary recreation surfaces as a typed OCR error, never silently.
   */
  async maybeRecycleWorkers() {
    const { recycleCandidateEveryPages, recyclePrimaryEveryPages } = this.profile;
    if (recycleCandidateEveryPages > 0
      && this.pagesSinceCandidateRecycle >= recycleCandidateEveryPages
      && this.candidates.size) {
      const workers = [...this.candidates.values()];
      this.candidates.clear();
      this.pagesSinceCandidateRecycle = 0;
      for (const w of workers) {
        try { await w.terminate(); } catch { /* already gone */ }
      }
    }
    if (recyclePrimaryEveryPages > 0
      && this.pagesSincePrimaryRecycle >= recyclePrimaryEveryPages
      && this.worker) {
      const langs = this.languages;
      const old = this.worker;
      this.worker = null;
      this.pagesSincePrimaryRecycle = 0;
      try { await old.terminate(); } catch { /* already gone */ }
      this.worker = await this.createWorker(langs);
    }
  }

  /**
   * Recognize one page from a grayscale buffer. canvasFactory(gray,
   * width, height) must return something Tesseract accepts (canvas
   * in browser). multipass=false: single-pass Phase 3 behaviour
   * (plus Phase 4 grid geometry) for A/B measurement.
   */
  async recognizeGray({ gray, width, height, page = null, mode = 'auto',
    psm = 'auto', dpi = 300, multipass = true, canvasFactory }) {
    if (!this.worker) {
      throw new OcrError(ErrorCodes.ENGINE_NOT_READY, 'OCR engine not initialized.');
    }
    if (this.cancelled) {
      throw new OcrError(ErrorCodes.OCR_CANCELLED, 'OCR रद्द केला. (OCR cancelled.)');
    }
    try {
      await this.maybeRecycleWorkers();
    } catch (err) {
      throw new OcrError(ErrorCodes.OCR_FAILED,
        `OCR worker पुन्हा सुरू करता आला नाही: ${err?.message || err} `
        + '(Could not restart the OCR worker; retry the page.)');
    }
    const started = performance.now();
    this.busy = true;
    try {
      if (mode === 'auto' || mode === 'grid') {
        const analysis = analyzeGrid(gray, width, height);
        if (analysis.isGrid || mode === 'grid') {
          const expanded = expandGrid(gray, width, height,
            analysis.isGrid ? analysis : { ...analysis, isGrid: true });
          if (expanded) {
            const gridPsm = psm === 'auto' ? '6' : psm;
            const extra = { tessedit_char_blacklist: GRID_BLACKLIST };
            const data = await this.recognizeOnce(this.worker, expanded.gray,
              expanded.width, expanded.height, gridPsm, dpi, canvasFactory, extra);
            let words = extractWords(data);
            let replacements = [];
            let passes = [];
            if (multipass && pageNeedsCandidates(words)
              && (this.languages.includes('mar') || this.languages.includes('hin'))) {
              const plan = [['mar', 'hin'], ['hin']]
                .filter((langs) => langs.join('+') !== this.languages.join('+'))
                .map((langs) => ({
                  name: 'grid-' + langs.join('+'), langs,
                  gray: expanded.gray, width: expanded.width,
                  height: expanded.height, psm: gridPsm, extra,
                }));
              ({ words, replacements, passes } = await this.runCandidates(
                words, plan, { margin: GRID_MARGIN, dpi, canvasFactory }));
            }
            const text = rebuildText(data.text || '', extractWords(data), words);
            return normalizeOcrResult(
              { text, confidence: data.confidence, words, lines: remapLines(data.lines, words) },
              {
                page, blank: false, mode: 'grid', psm: gridPsm, skewDeg: 0,
                languages: this.languages, replacements, passes,
                ms: Math.round(performance.now() - started),
              });
          }
        }
      }
      const pre = preprocessGray(gray, width, height, mode);
      if (pre.stats.blank) {
        return normalizeOcrResult({ text: '', confidence: null, words: [], lines: [] }, {
          page, blank: true, mode: pre.mode, psm: null,
          skewDeg: pre.skewDeg, languages: this.languages,
          replacements: [], passes: [],
          ms: Math.round(performance.now() - started),
        });
      }
      const analysis = analyzeGrid(gray, width, height);
      // Ruled tables: whiten ruling lines for recognition only; layout
      // reconstruction uses the original image (Phase 5).
      const deruled = eraseRulings(pre.gray, width, height);
      if (deruled) pre.gray = deruled;
      let resolvedPsm = choosePsm(pre.stats, psm);
      if (deruled && psm === 'auto') resolvedPsm = '6';
      if (psm === 'auto' && resolvedPsm === '3') {
        const layout = layoutPsm(analysis);
        if (layout) resolvedPsm = layout;
      }
      const data = await this.recognizeOnce(this.worker, pre.gray, width, height,
        resolvedPsm, dpi, canvasFactory);
      let words = extractWords(data);
      let replacements = [];
      let passes = [];
      if (multipass && mode === 'auto' && pageNeedsCandidates(words)) {
        const plan = [];
        const primary = this.languages;
        const devanagariPrimary = primary.includes('mar') || primary.includes('hin');
        if (primary.includes('mar') && !primary.includes('hin')) {
          plan.push({ name: 'mar+hin', langs: ['mar', 'hin'],
            gray: pre.gray, width, height, psm: resolvedPsm });
        }
        if (devanagariPrimary && !primary.includes('eng')
          && words.some(isGarbageWord)) {
          plan.push({ name: 'mar+eng', langs: ['mar', 'eng'],
            gray: pre.gray, width, height, psm: resolvedPsm });
        }
        if (devanagariPrimary && !primary.includes('san')) {
          // ङ/ॐ/ऋ are in the san unicharset, not mar. The asset
          // loads on demand inside the worker (local .b64 only).
          plan.push({ name: 'san', langs: ['san'],
            gray: pre.gray, width, height, psm: resolvedPsm });
        }
        if (Math.abs(pre.skewDeg) < 0.7 && pre.mode !== 'adaptive') {
          const adaptive = preprocessGray(gray, width, height, 'adaptive');
          plan.push({ name: 'adaptive', langs: primary,
            gray: adaptive.gray, width, height, psm: resolvedPsm });
        }
        const tableLike = analysis.rows.length >= 3
          && analysis.medianCols > 0 && analysis.medianCols <= 4;
        if (tableLike) {
          const up = upscaleGray(pre.gray, width, height, 2);
          plan.push({ name: 'upscale2', langs: primary,
            gray: up.gray, width: up.width, height: up.height,
            psm: resolvedPsm, scale: 0.5 });
        }
        ({ words, replacements, passes } = await this.runCandidates(
          words, plan, { margin: PROSE_MARGIN, dpi, canvasFactory }));
      }
      const text = rebuildText(data.text || '', extractWords(data), words);
      return normalizeOcrResult(
        { text, confidence: data.confidence, words, lines: remapLines(data.lines, words) },
        {
          page, blank: false, mode: pre.mode, psm: resolvedPsm,
          skewDeg: pre.skewDeg, languages: this.languages,
          replacements, passes,
          ms: Math.round(performance.now() - started),
        });
    } catch (err) {
      if (err instanceof OcrError) throw err;
      if (this.cancelled) {
        throw new OcrError(ErrorCodes.OCR_CANCELLED, 'OCR रद्द केला. (OCR cancelled.)');
      }
      throw new OcrError(ErrorCodes.OCR_FAILED,
        `OCR अयशस्वी: ${err?.message || err} (OCR failed; retry the page.)`);
    } finally {
      this.busy = false;
      this.pagesSinceCandidateRecycle++;
      this.pagesSincePrimaryRecycle++;
    }
  }

  /** Cancel: Tesseract has no soft cancel, terminate both workers. */
  async cancel() {
    this.cancelled = true;
    if (this.cancelReject) {
      this.cancelReject(new OcrError(
        ErrorCodes.OCR_CANCELLED, 'OCR रद्द केला. (OCR cancelled.)'));
    }
    await this.terminate();
  }

  async terminate() {
    const workers = [this.worker, ...this.candidates.values()].filter(Boolean);
    this.worker = null;
    this.candidates.clear();
    this.languages = [];
    this.pagesSinceCandidateRecycle = 0;
    this.pagesSincePrimaryRecycle = 0;
    for (const worker of workers) {
      try { await worker.terminate(); } catch { /* already gone */ }
    }
  }
}

/** Browser canvas factory: grayscale buffer -> canvas.
 *  grayToCanvas.release zeroes the canvas so its RGBA backing store
 *  is freed between passes instead of lingering until GC. */
export function grayToCanvas(gray, width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const image = ctx.createImageData(width, height);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) {
    image.data[j] = gray[i];
    image.data[j + 1] = gray[i];
    image.data[j + 2] = gray[i];
    image.data[j + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}
grayToCanvas.release = (canvas) => {
  if (canvas) { canvas.width = 0; canvas.height = 0; }
};
