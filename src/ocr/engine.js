// Local Tesseract.js OCR engine (Phase 3). Fully self-hosted: the
// library, worker, WASM core and traineddata all load from vendor/ocr/
// on this origin under the strict CSP (connect-src 'self' blob:).
// No CDN, no cloud OCR, no document transfer. cacheMethod 'none' keeps
// traineddata out of IndexedDB/web storage; the worker is reused across
// pages and terminated on cancel/close to bound memory.
import { OcrEngine } from './engine-interface.js';
import { OcrError, ErrorCodes } from '../core/errors.js';
import { languageByCode } from '../core/config.js';
import { preprocessGray, choosePsm } from './preprocess.js';
import { analyzeGrid, expandGrid, layoutPsm } from './grid.js';
import { normalizeOcrResult } from './result.js';

const VENDOR = new URL('../../vendor/ocr/', import.meta.url);

/** Validate a language selection. Sanskrit is honestly unavailable. */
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
        + 'asset जोडल्याशिवाय संस्कृत OCR चालणार नाही. '
        + `(Sanskrit model not bundled; self-host ${lang.asset} first.)`);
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

export class TesseractOcrEngine extends OcrEngine {
  constructor({ onProgress } = {}) {
    super();
    this.onProgress = onProgress || (() => {});
    this.worker = null;
    this.languages = [];
    this.cancelled = false;
    this.busy = false;
  }

  async init(languages = ['mar']) {
    const langs = validateLanguages(languages);
    if (this.worker && langs.join('+') === this.languages.join('+')) return;
    await this.terminate();
    this.cancelled = false;
    const Tesseract = await loadLibrary();
    this.worker = await Tesseract.createWorker(langs.join('+'), 1, {
      workerPath: new URL('worker.min.js', VENDOR).href,
      corePath: VENDOR.href,
      langPath: VENDOR.href,
      gzip: true,
      cacheMethod: 'none',
      logger: (m) => this.onProgress({
        status: m.status,
        progress: typeof m.progress === 'number' ? m.progress : null,
      }),
    });
    this.languages = langs;
  }

  /**
   * Recognize one page from a grayscale buffer.
   * @param {{gray:Uint8ClampedArray,width:number,height:number,page?:number,
   *   mode?:string,psm?:string,dpi?:number,canvasFactory?:Function}} input
   * canvasFactory(gray,width,height) must return something Tesseract
   * accepts (canvas in browser). Injected so the pipeline stays testable.
   */
  async recognizeGray({ gray, width, height, page = null, mode = 'auto',
    psm = 'auto', dpi = 300, canvasFactory }) {
    if (!this.worker) {
      throw new OcrError(ErrorCodes.ENGINE_NOT_READY, 'OCR engine not initialized.');
    }
    if (this.cancelled) {
      throw new OcrError(ErrorCodes.OCR_CANCELLED, 'OCR रद्द केला. (OCR cancelled.)');
    }
    const started = performance.now();
    // Glyph-grid (barakhadi) pages: gutter expansion + PSM 6, measured
    // far better than any plain mode. Auto-detected in auto mode, or
    // forced with mode 'grid'. Explicit non-auto modes are respected.
    if (mode === 'auto' || mode === 'grid') {
      const analysis = analyzeGrid(gray, width, height);
      if (analysis.isGrid || mode === 'grid') {
        const expanded = expandGrid(gray, width, height,
          analysis.isGrid ? analysis : { ...analysis, isGrid: true });
        if (expanded) {
          return this.recognizeGray({
            gray: expanded.gray, width: expanded.width,
            height: expanded.height, page, mode: 'raw',
            psm: psm === 'auto' ? '6' : psm, dpi, canvasFactory,
          }).then((result) => ({ ...result, mode: 'grid', grid: true }));
        }
      }
    }
    const pre = preprocessGray(gray, width, height, mode);
    if (pre.stats.blank) {
      // Conservative blank: no engine call, empty text, confidence null.
      return normalizeOcrResult({ text: '', confidence: null, words: [], lines: [] }, {
        page, blank: true, mode: pre.mode, psm: null,
        skewDeg: pre.skewDeg, languages: this.languages,
        ms: Math.round(performance.now() - started),
      });
    }
    let resolvedPsm = choosePsm(pre.stats, psm);
    if (psm === 'auto' && resolvedPsm === '3') {
      const layout = layoutPsm(analyzeGrid(gray, width, height));
      if (layout) resolvedPsm = layout;
    }
    await this.worker.setParameters({
      tessedit_pageseg_mode: resolvedPsm,
      preserve_interword_spaces: '1',
      user_defined_dpi: String(dpi),
    });
    if (this.cancelled) {
      throw new OcrError(ErrorCodes.OCR_CANCELLED, 'OCR रद्द केला. (OCR cancelled.)');
    }
    this.busy = true;
    try {
      const image = canvasFactory(pre.gray, width, height);
      const { data } = await this.worker.recognize(image);
      if (this.cancelled) {
        throw new OcrError(ErrorCodes.OCR_CANCELLED, 'OCR रद्द केला. (OCR cancelled.)');
      }
      return normalizeOcrResult(data, {
        page, blank: false, mode: pre.mode, psm: resolvedPsm,
        skewDeg: pre.skewDeg, languages: this.languages,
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
    }
  }

  /** Cancel in-flight work. Tesseract has no soft cancel: terminate the
   *  worker; the next init() recreates it (retry path). */
  async cancel() {
    this.cancelled = true;
    await this.terminate();
  }

  async terminate() {
    if (this.worker) {
      const worker = this.worker;
      this.worker = null;
      this.languages = [];
      try { await worker.terminate(); } catch { /* already gone */ }
    }
  }
}

/** Browser canvas factory: grayscale buffer -> canvas for Tesseract. */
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
