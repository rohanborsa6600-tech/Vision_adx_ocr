// One local WASM worker. Select whole readings only. Word edits require consent.
const workerURL = new URL("model-worker.js", document.currentScript.src);
const engineURL = new URL("../vendor/ocr", workerURL).href;
window.LocalOCREngine = {
  worker: null,
  key: "",
  generation: 0,
  queue: Promise.resolve(),

  async init(options, status) {
    const languages = ["mar"];
    if (options.hindi) languages.push("hin");
    if (options.english) languages.push("eng");
    const model = ["fast", "best"].includes(options.model) ? options.model : "standard";
    const key = model + ":" + languages.join("+");
    if (this.worker && this.key === key) return;
    await this.release();
    status?.("स्थानिक OCR मॉडेल लोड होत आहे…");
    const config = {
      workerPath: workerURL.href,
      workerBlobURL: false,
      corePath: engineURL,
      langPath: engineURL,
      cacheMethod: "none",
      logger: m => {
        if (m.status === "recognizing text") {
          this.status?.(`OCR स्कॅनिंग: ${Math.round(m.progress * 100)}%`);
        }
      }
    };
    if (model !== "standard") {
      config.langPath = `https://cdn.jsdelivr.net/gh/tesseract-ocr/tessdata_${model}@4.1.0`;
      config.gzip = false;
      // Tesseract.js defaults to a language-only cache key across model families.
      config.cacheMethod = "none";
    }
    // Tesseract.js 5.1.1 signals loadLanguage failures through errorHandler
    // without rejecting createWorker. Surface both failure channels to the queue.
    try {
      this.worker = await new Promise((resolve, reject) => {
        config.errorHandler = reason => reject(new Error(String(reason)));
        Tesseract.createWorker(languages, 1, config).then(resolve, reject);
      });
    } catch (cause) {
      const failure = new Error("OCR मॉडेल उघडले नाही. कनेक्शन व फाइलची अखंडता तपासा.", { cause });
      failure.name = "ModelLoadError";
      throw failure;
    }
    this.key = key;
  },

  flags(text) {
    const flags = [];
    if (/\p{Script=Devanagari}/u.test(text) && /[a-z]/i.test(text)) flags.push("लिपी बदल");
    if (/(?:^|\s)[ािीुूृेैोौॅॉंःँ्]|([ािीुूृेैोौॅॉंःँ्])\1/u.test(text)) flags.push("मात्रा किंवा चिन्ह");
    if (/[\u0900-\u097f]:/u.test(text)) flags.push("विसर्ग तपासा");
    return flags;
  },

  // Only flag possible missing spaces between complete graphemes. Never split a cluster.
  spacing(word) {
    if (!Intl.Segmenter || !word.symbols?.length || !word.bbox ||
        !/^[\p{L}\p{M}\u200c\u200d]+$/u.test(word.text)) return "";
    this.segmenter ??= new Intl.Segmenter("mr");
    const segments = [...this.segmenter.segment(word.text)];
    if (segments.length < 2 || word.symbols.map(s => s.text).join("") !== word.text) return "";
    const boundaries = new Set(segments.map(s => s.index));
    let result = "", offset = 0, last = null;
    for (const s of word.symbols) {
      if (!s.bbox) return "";
      const gap = last && s.bbox.x0 - last.x1;
      if (gap > (word.bbox.y1 - word.bbox.y0) * 0.28 && boundaries.has(offset) &&
          !/[्‍]$/u.test(result) && !/^\p{M}/u.test(s.text)) result += " ";
      result += s.text;
      offset += s.text.length;
      last = s.bbox;
    }
    return result === word.text ? "" : result;
  },

  async read(source, psm) {
    await this.worker.setParameters({
      preserve_interword_spaces: "1",
      tessedit_pageseg_mode: String(psm)
    });
    const { data } = await this.worker.recognize(source);
    return {
      text: data.text || "",
      confidence: Number.isFinite(data.confidence) ? data.confidence : null,
      lines: data.lines || [], words: data.words || [],
      blocks: data.blocks || [], paragraphs: data.paragraphs || []
    };
  },

  async candidate(canvas, mode) {
    try {
      const r = await this.read(canvas, mode);
      return { text: r.text, confidence: r.confidence };
    } finally {
      canvas.width = canvas.height = 0;
    }
  },

  // Compare complete engine readings. Never discard a nonempty competing reading.
  score(result) {
    if (!result.text.trim()) return -Infinity;
    return (result.confidence ?? 0) - this.flags(result.text).length * 8;
  },

  // The coordinates are from the untouched rendering, even for a deskewed reading.
  verificationLines(lines, image) {
    const selected = [];
    for (const line of lines) {
      if (!line?.bbox || !line.text) continue;
      const numeric = /[0-9०-९₹%$€£]/u.test(line.text);
      // Include uncertain clusters even when the model returned no digits at all.
      const uncertain = line.words?.some(w => w.confidence < 85 &&
        /[्ृॄॅॉँंःऱळङञऋॠ]/u.test(w.text));
      if (!numeric && !uncertain) continue;
      const { x0, x1, y0, y1 } = line.bbox;
      if (![x0, x1, y0, y1].every(Number.isFinite) || x1 <= x0 || y1 <= y0) continue;
      selected.push({ text: line.text, numeric, x: x0 / image.width, y: y0 / image.height,
        w: (x1 - x0) / image.width, h: (y1 - y0) / image.height });
    }
    return selected.sort((a, b) => Number(b.numeric) - Number(a.numeric));
  },

  canSelect(first, other) {
    const length = s => s.replace(/\s/gu, "").length;
    const rows = s => s.split(/\n/).filter(row => row.trim()).length;
    const symbols = s => (s.match(/[0-9०-९₹%$€£]+/gu) || []).join(" ");
    // A changed digit is flagged for visual review. Missing digits or currency
    // symbols and clipped readings are grounds to keep the first pass.
    const shape = s => symbols(s).replace(/[0-9]/gu, "#").replace(/[०-९]/gu, "@");
    return shape(first) === shape(other) && length(other) >= length(first) * 0.97 &&
      rows(other) >= rows(first);
  },

  regularGrid(grid) {
    if (!grid || grid.strips.length < 3) return false;
    const counts = grid.strips.map(row => row.parts.length);
    return Math.min(...counts) >= 0.75 * Math.max(...counts);
  },

  async scan(source, options) {
    const image = options.image || await OCRVision.decode(source);
    const info = OCRVision.analyze(image);
    const kind = Object.hasOwn(OCRVision.modes, options.kind) ? options.kind : info.kind;
    const single = ["character", "word", "line"].includes(kind);
    // First read the complete original. A word box may omit tiny marks.
    const psm = single ? 6 : OCRVision.modes[kind];
    // Decide segmentation by pixels alone, before seeing the text or confidence.
    const chart = kind === "table" && this.regularGrid(info.grid);
    const straighten = kind === "paragraph" && Math.abs(info.angle) >= 1;
    const original = await this.read(source, psm);
    const review = { kind, model: this.key, angle: info.angle, choices: [], flags: this.flags(original.text) };
    original.review = review;
    review.visual = this.verificationLines(original.lines, image);
    try {
      const region = single && info.box;
      const shortClear = single && original.text.trim() && original.confidence >= 90;
      if ((!shortClear || options.otsu) && (info.grid || single || info.faint || info.angle || !original.text.trim() || options.otsu ||
          (info.height && info.height < 18))) {
        const widen = info.grid && !options.otsu;
        // Grid resampling is sensitive to canvas vs decoded PNG interpolation.
        // Retain the Phase 2.1 PNG path for this comparison only.
        let canvas;
        if (widen && options.image) {
          // On small devices let drawImage decode on demand, avoiding a
          // speculative full-resolution decode before the grid canvas exists.
          const decoded = options.mode === "low"
            ? await PDFSlicer._loadImageFile(source)
            : await OCRVision.decode(source);
          try {
            const grid = OCRVision.analyze(decoded).grid;
            if (!grid) return original;
            canvas = OCRVision.expandGrid(decoded, grid);
          } finally {
            decoded.removeAttribute("src");
          }
        } else {
          canvas = widen ? OCRVision.expandGrid(image, info.grid) :
            OCRVision.crop(image, region, info.height < 24 ? 2 : 1, info.angle);
        }
        if (options.otsu) {
          PDFSlicer._preprocessForDevanagari(canvas.getContext("2d"), canvas.width, canvas.height);
        } else if (!widen && !straighten) {
          OCRVision.enhance(canvas, info.faint);
        }
        const result = await this.candidate(canvas, single ? OCRVision.modes[kind] : 6);
        const available = [original.text, ...original.lines.map(line => line.text),
          ...original.words.map(w => w.text), ...original.blocks.map(b => b.text),
          ...original.paragraphs.map(p => p.text)].some(value => value?.trim());
        if (result.text.trim() && !available) {
          // The alternate has different coordinates. Keep its text, never reuse its boxes.
          review.firstText = original.text;
          review.flags.push(...this.flags(result.text));
          review.flags.push("पर्यायी प्रतिमेतून मिळालेला मजकूर तपासा");
          return { ...result, lines: [], words: [], review };
        }
        if (result.text.trim() && original.text.trim() && result.text !== original.text) {
          // Never patch characters or splice words. Keep both complete engine outputs.
          // Reject a geometrically clipped or low-confidence alternate, even on a grid.
          if ((chart || straighten) && !options.otsu && options.selectReading !== false &&
              this.canSelect(original.text, result.text) &&
              this.score(result) > this.score(original)) {
            review.processing = chart ? "अक्षरतक्त्यातील अंतर" : "कलदुरुस्ती";
            review.firstText = original.text;
            const digits = s => s.replace(/[^0-9०-९₹%$€£]/gu, "");
            if (digits(original.text) !== digits(result.text)) {
              review.flags.push("अंक किंवा रक्कम दोन्ही वाचनांत वेगळी आहे. मूळ प्रतिमा तपासा.");
            }
            review.flags.push(...this.flags(result.text).filter(flag => !review.flags.includes(flag)));
            review.flags.push(review.processing + " वापरले. दोन्ही वाचने मूळ OCR मध्ये तपासा.");
            review.choices.push({ original: result.text, proposed: original.text,
              reason: "प्रक्रियेपूर्वीचे पूर्ण वाचन", confidence: original.confidence, page: true });
            // Transformed boxes must not be used for figure crops or invented layout.
            return { ...result, lines: [], words: [], sourceLines: original.lines, review };
          }
          const preferred = this.score(result) > this.score(original);
          const label = widen ? "अक्षरांतील अंतर" : "पर्यायी पान";
          review.choices.push({ original: original.text, proposed: result.text,
            reason: preferred ? label + " • अधिक गुण, पडताळा" : label, confidence: result.confidence, page: true });
        }
      }

      const mixed = /[\u0900-\u097f]/u.test(original.text);
      const suspects = [];
      const tableCell = kind === "table" && !info.grid;
      // Narrow letters in rows with numbers may be misread digits. Use the row
      // only to prioritize inspection, never to infer or substitute a value.
      const numericRows = tableCell ? original.lines.filter(line =>
        line.bbox && /[0-9०-९]/u.test(line.text)) : [];
      for (const word of original.words) {
        if (!word.text?.trim() || !word.bbox) continue;
        // Precise punctuation, numbers and ordinary high-confidence words are
        // especially vulnerable to false spacing suggestions.
        const spaced = info.grid || word.confidence < 60 ? this.spacing(word) : "";
        if (spaced && review.choices.length < 8) {
          review.choices.push({ original: word.text, proposed: spaced, reason: "अक्षरांमधील अंतर" });
        }
        const script = mixed && /[a-z]/i.test(word.text);
        const complex = /[्ृॄॅॉँंःऱळङञऋॠ]/u.test(word.text);
        const { x0, x1, y0, y1 } = word.bbox;
        const possibleDigit = tableCell && word.confidence < 85 && x1 - x0 <= (y1 - y0) * 2 &&
          /^\p{L}\p{M}*\p{L}?$/u.test(word.text) && numericRows.some(({ bbox }) =>
            bbox.y0 <= (y0 + y1) / 2 && bbox.y1 >= (y0 + y1) / 2);
        if (possibleDigit || script || this.flags(word.text).length || word.confidence < (complex ? 83 : 64)) {
          const priority = (possibleDigit ? 200 : 0) + (script ? 100 : 0) + (complex ? 25 : 0);
          suspects.push({ word, priority: priority - word.confidence });
        }
      }
      suspects.sort((a, b) => b.priority - a.priority);
      if (suspects.length) review.flags.push(`${suspects.length} शब्द तपासा`);
      // A page comparison already covers all regions. Avoid repeated expensive passes.
      const budget = review.choices.some(c => c.page) ? 0 : 2;
      for (const { word } of suspects.slice(0, budget)) {
        const canvas = OCRVision.crop(image, word.bbox, 2, 0, 320000);
        // A cell can be a short line, including digits read as letters.
        if (!tableCell) OCRVision.enhance(canvas, false);
        if (Intl.Segmenter) this.segmenter ??= new Intl.Segmenter("mr");
        const one = this.segmenter && [...this.segmenter.segment(word.text)].length === 1;
        const result = await this.candidate(canvas, tableCell ? 7 : one ? 10 : 8);
        const numeric = /\p{N}/u.test(word.text);
        if (result.text.trim() && result.text.trim() !== word.text &&
            (!numeric || /\p{N}/u.test(result.text)) &&
            (result.confidence ?? 0) >= (word.confidence ?? 0)) {
          review.choices.push({ original: word.text, proposed: result.text.trim(),
            reason: "शब्दाचे पर्यायी वाचन", confidence: result.confidence });
        }
      }
    } catch {
      review.flags.push("पर्यायी वाचन अयशस्वी. मूळ वाचन सुरक्षित आहे.");
    }
    return original;
  },

  recognizePage(source, status, options = {}) {
    const generation = this.generation;
    const run = async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        const cancelled = () => generation !== this.generation || options.signal?.aborted;
        if (cancelled()) throw new DOMException("प्रक्रिया रद्द केली.", "AbortError");
        let abort, timer;
        try {
          this.status = status;
          await this.init(options, status);
          if (cancelled()) throw new DOMException("प्रक्रिया रद्द केली.", "AbortError");
          // Terminating a WASM worker need not settle its pending recognize promise.
          const interrupted = new Promise((_, reject) => {
            abort = () => reject(new DOMException("प्रक्रिया रद्द केली.", "AbortError"));
            options.signal?.addEventListener("abort", abort, {once:true});
            timer = setTimeout(() => reject(new Error("OCR वेळमर्यादा संपली.")), 180000);
          });
          return await Promise.race([this.scan(source, options), interrupted]);
        } catch (error) {
          await this.release();
          if (attempt || cancelled()) throw error;
          status?.("OCR पुन्हा प्रयत्न करत आहे…");
        } finally {
          clearTimeout(timer);
          if (abort) options.signal?.removeEventListener("abort", abort);
          this.status = null;
        }
      }
    };
    const result = this.queue.then(run);
    this.queue = result.then(() => {}, () => {});
    return result;
  },

  async release() {
    const worker = this.worker;
    this.worker = null;
    if (worker) await worker.terminate().catch(() => {});
  },

  async terminate() {
    this.generation++;
    await this.queue;
    await this.release();
  }
};
